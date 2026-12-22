package config

import (
	"testing"

	"github.com/liljimmyk99/penny-pincher/backend/internal/ratelimit"
)

// env returns a getenv that reads from m; a name that isn't in m is unset.
func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestDefaults(t *testing.T) {
	c, err := Load(env(nil))
	if err != nil || c.Port != 8080 || c.DBPath != "/data/spend.db" || c.LogLevel != "info" {
		t.Fatalf("got %+v, %v", c, err)
	}
}

func TestOverrides(t *testing.T) {
	c, err := Load(env(map[string]string{"PORT": "9000", "DB_PATH": "/x.db", "LOG_LEVEL": "debug"}))
	if err != nil || c.Port != 9000 || c.DBPath != "/x.db" || c.LogLevel != "debug" {
		t.Fatalf("got %+v, %v", c, err)
	}
}

func TestInvalid(t *testing.T) {
	for _, m := range []map[string]string{{"PORT": "abc"}, {"PORT": "70000"}, {"LOG_LEVEL": "loud"}} {
		if _, err := Load(env(m)); err == nil {
			t.Errorf("expected error for %v", m)
		}
	}
}

func TestRateLimitOverrides(t *testing.T) {
	c, err := Load(env(nil))
	if err != nil || c.RateLimitPerIP != (ratelimit.Rule{}) || c.RateLimitPerUser != (ratelimit.Rule{}) {
		t.Fatalf("defaults: got %+v, %v", c, err)
	}
	c, err = Load(env(map[string]string{"RATE_LIMIT_PER_IP": "200/400", "RATE_LIMIT_PER_USER": "0.5/3", "RATE_LIMIT_LOGIN": "100/200"}))
	if err != nil || c.RateLimitPerIP != (ratelimit.Rule{Rate: 200, Burst: 400}) || c.RateLimitPerUser != (ratelimit.Rule{Rate: 0.5, Burst: 3}) || c.RateLimitLogin != (ratelimit.Rule{Rate: 100, Burst: 200}) {
		t.Fatalf("overrides: got %+v, %v", c, err)
	}
	for _, v := range []string{"20", "x/40", "20/x", "0/40", "20/0", "-1/4"} {
		if _, err := Load(env(map[string]string{"RATE_LIMIT_PER_IP": v})); err == nil {
			t.Errorf("expected an error for %q", v)
		}
	}
}

func TestBackupConfig(t *testing.T) {
	c, err := Load(env(nil))
	if err != nil || c.Backup.Enabled() {
		t.Fatalf("disabled by default: got %+v, %v", c.Backup, err)
	}
	if _, err := Load(env(map[string]string{"BACKUP_AGE_RECIPIENT": "age1x"})); err == nil {
		t.Fatal("expected an error: recipient without S3 settings")
	}
	c, err = Load(env(map[string]string{
		"BACKUP_AGE_RECIPIENT": "age1x", "BACKUP_S3_ENDPOINT": "s3.example.com", "BACKUP_S3_BUCKET": "b",
		"BACKUP_S3_ACCESS_KEY": "k", "BACKUP_S3_SECRET_KEY": "s",
	}))
	if err != nil || !c.Backup.Enabled() || c.Backup.Insecure {
		t.Fatalf("got %+v, %v", c.Backup, err)
	}
}

func TestBackupInsecureOnlyInTestMode(t *testing.T) {
	m := map[string]string{
		"BACKUP_AGE_RECIPIENT": "age1x", "BACKUP_S3_ENDPOINT": "minio:9000", "BACKUP_S3_BUCKET": "b",
		"BACKUP_S3_ACCESS_KEY": "k", "BACKUP_S3_SECRET_KEY": "s", "BACKUP_S3_INSECURE": "1",
	}
	if _, err := Load(env(m)); err == nil {
		t.Fatal("expected an error for plain HTTP to the bucket outside test mode")
	}
	m["APP_TEST_MODE"] = "1"
	c, err := Load(env(m))
	if err != nil || !c.Backup.Insecure || !c.TestMode {
		t.Fatalf("test mode: got %+v, %v", c.Backup, err)
	}
}

func TestBackupFolderConfig(t *testing.T) {
	ok := map[string]string{"BACKUP_AGE_RECIPIENT": "age1x", "BACKUP_DIR": "/backups/",
		"BACKUP_HOST_DIR": "/srv/penny-pincher/backups", "BACKUP_SSH_HOST": "admin@mac-mini.local", "BACKUP_GROUP_GID": "1500"}
	c, err := Load(env(ok))
	if err != nil || c.Backup.Dir != "/backups" || c.Backup.GroupGID != 1500 || c.Backup.S3Enabled() {
		t.Fatalf("folder only: got %+v, %v", c.Backup, err)
	}
	if c, _ := Load(env(map[string]string{})); c.Backup.GroupGID != -1 {
		t.Fatalf("no group: %d", c.Backup.GroupGID)
	}
	bad := []map[string]string{
		{"BACKUP_DIR": "backups"},
		{"BACKUP_DIR": "/back ups"},
		{"BACKUP_HOST_DIR": "/srv/$(id)"},
		{"BACKUP_HOST_DIR": "/srv/../etc"},
		{"BACKUP_HOST_DIR": "relative/dir"},
		{"BACKUP_SSH_HOST": "-oProxyCommand=x"},
		{"BACKUP_SSH_HOST": "mac mini"},
		{"BACKUP_SSH_HOST": "host;rm"},
		{"BACKUP_GROUP_GID": "staff"},
		{"BACKUP_GROUP_GID": "-1"},
		{"BACKUP_S3_ENDPOINT": "s3.example.com"}, // partial S3 with a folder
	}
	for _, b := range bad {
		m := map[string]string{"BACKUP_AGE_RECIPIENT": "age1x", "BACKUP_DIR": "/backups"}
		for k, v := range b {
			m[k] = v
		}
		if _, err := Load(env(m)); err == nil {
			t.Errorf("%v: want error", b)
		}
	}
	// Recipient but no destination.
	if _, err := Load(env(map[string]string{"BACKUP_AGE_RECIPIENT": "age1x", "BACKUP_HOST_DIR": "/srv/b"})); err == nil {
		t.Error("no destination: want error")
	}
}
