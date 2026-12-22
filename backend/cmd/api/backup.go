package main

import (
	"context"
	"database/sql"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"

	"filippo.io/age"

	"github.com/liljimmyk99/penny-pincher/backend/internal/backup"
	"github.com/liljimmyk99/penny-pincher/backend/internal/config"
)

const backupUsage = `usage:
  api backup now                      take a manual encrypted snapshot and save it
  api backup restore --in <file.sqlite.age> --identity <age-key-file> --out <new.db>`

// newBackupService builds the snapshot service, or nil when backups are not
// configured. cfg names the public key and the destinations: the local folder is the main one and
// S3 a copy of it, or S3 alone when no folder is set. db is the database to snapshot. tempDir is
// where the plaintext snapshot is written, "" for the system temp directory. A bad key, a bad S3
// setting or a folder that isn't writable is returned as an error.
func newBackupService(cfg config.Backup, db *sql.DB, tempDir string) (*backup.Service, error) {
	if !cfg.Enabled() {
		return nil, nil
	}
	rcpt, err := backup.ParseRecipient(cfg.Recipient)
	if err != nil {
		return nil, err
	}
	svc := &backup.Service{DB: db, Recipient: rcpt, TempDir: tempDir, HostDir: cfg.HostDir, SSHHost: cfg.SSHHost}
	var s3 backup.Bucket
	if cfg.S3Enabled() {
		b, err := backup.NewS3(cfg.Endpoint, cfg.Bucket, cfg.Region, cfg.AccessKey, cfg.SecretKey, cfg.Insecure)
		if err != nil {
			return nil, err
		}
		s3 = b
	}
	if cfg.Dir != "" {
		// Fails start-up clearly when the folder isn't writable.
		dir, err := backup.NewLocalDir(cfg.Dir, cfg.GroupGID)
		if err != nil {
			return nil, err
		}
		svc.Bucket, svc.Mirror = dir, s3 // folder first; S3, when set, as a copy
	} else {
		svc.Bucket = s3
	}
	return svc, nil
}

// runBackup handles `api backup ...`. "restore" needs the private key and no
// server settings, so it works on any machine. args starts with the subcommand, "now" or "restore".
// "now" takes a manual snapshot of db with the settings in cfg; "restore" uses neither, so db may
// be nil. The result is written to out. Anything else in args returns the usage text as an error.
func runBackup(ctx context.Context, cfg config.Config, db *sql.DB, args []string, out io.Writer) error {
	if len(args) == 0 {
		return errors.New(backupUsage)
	}
	switch args[0] {
	case "now":
		svc, err := newBackupService(cfg.Backup, db, "")
		if err != nil {
			return err
		}
		if svc == nil {
			return errors.New("backups are not configured: set BACKUP_AGE_RECIPIENT and BACKUP_DIR (or the BACKUP_S3_* variables)")
		}
		res, err := svc.Run(ctx, backup.Manual)
		if err != nil {
			return err
		}
		fmt.Fprintln(out, "saved", res.Key)
		return nil
	case "restore":
		return runRestore(ctx, args[1:], out)
	}
	return errors.New(backupUsage)
}

// runRestore decrypts a downloaded snapshot into a new database file and checks it. args holds the
// --in, --identity and --out flags, all required; the --out file must not exist yet. A line is
// written to out on success. A restored file that fails verification is removed and the error
// returned.
func runRestore(ctx context.Context, args []string, out io.Writer) error {
	fs := flag.NewFlagSet("backup restore", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	in := fs.String("in", "", "encrypted snapshot (.sqlite.age)")
	idFile := fs.String("identity", "", "age private key file")
	dst := fs.String("out", "", "database file to create (must not exist)")
	if err := fs.Parse(args); err != nil {
		return fmt.Errorf("%w\n%s", err, backupUsage)
	}
	if *in == "" || *idFile == "" || *dst == "" {
		return errors.New("--in, --identity and --out are required\n" + backupUsage)
	}
	f, err := os.Open(*idFile)
	if err != nil {
		return err
	}
	defer f.Close()
	ids, err := age.ParseIdentities(f)
	if err != nil {
		return fmt.Errorf("read identity: %w", err)
	}
	if err := backup.RestoreFile(ctx, *in, *dst, ids...); err != nil {
		return err
	}
	if err := backup.VerifyFile(ctx, *dst); err != nil {
		os.Remove(*dst)
		return err
	}
	fmt.Fprintf(out, "restored and verified %s\n", *dst)
	return nil
}
