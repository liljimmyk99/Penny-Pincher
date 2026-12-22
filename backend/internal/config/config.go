// Package config loads settings from environment variables.
package config

import (
	"fmt"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/liljimmyk99/penny-pincher/backend/internal/ratelimit"
)

// Config holds runtime settings. Secrets come from the environment only.
type Config struct {
	Port     int
	DBPath   string
	LogLevel string
	Version  string

	// TestMode is APP_TEST_MODE=1, set only by the e2e stack. It is the one
	// switch that allows plain HTTP to the backup bucket.
	TestMode bool

	// RateLimitPerIP and RateLimitPerUser override the API's default rate
	// limits (RATE_LIMIT_PER_IP / RATE_LIMIT_PER_USER, "requests-per-second/burst",
	// e.g. "20/40"). Zero means the default. The e2e suite raises them because
	// every test reaches the API from one IP; production leaves them unset.
	RateLimitPerIP   ratelimit.Rule
	RateLimitPerUser ratelimit.Rule
	// RateLimitLogin overrides the per-username sign-in limit (RATE_LIMIT_LOGIN).
	RateLimitLogin ratelimit.Rule

	// Backup settings. Backups are enabled only when the recipient is set;
	// then at least one destination (a folder or S3) is required too.
	Backup Backup
}

// Backup configures encrypted snapshots (AGENTS.md section 8, #308).
type Backup struct {
	// Dir is the folder inside the container (BACKUP_DIR), on the encrypted
	// volume. HostDir is the same folder's path on the host (BACKUP_HOST_DIR)
	// and SSHHost the SSH name shown in the scp line (BACKUP_SSH_HOST); both
	// are only shown to admins. GroupGID (BACKUP_GROUP_GID, -1 when unset) is
	// the group that may read the folder.
	Dir      string
	HostDir  string
	SSHHost  string
	GroupGID int

	// Recipient is the age public key ("age1..."). The server never holds the
	// private key, so it cannot read past backups.
	Recipient string
	// Endpoint is the S3-compatible host[:port] with no scheme.
	Endpoint  string
	Bucket    string
	Region    string
	AccessKey string
	SecretKey string
	// Insecure uses plain HTTP to the endpoint (BACKUP_S3_INSECURE=1). It is for
	// local test buckets only, so Load allows it only with APP_TEST_MODE=1.
	Insecure bool
}

// Enabled reports whether backups are configured.
func (b Backup) Enabled() bool { return b.Recipient != "" }

// S3Enabled reports whether an S3 bucket is configured (any BACKUP_S3_*
// setting given; Validate then requires the rest).
func (b Backup) S3Enabled() bool {
	return b.Endpoint != "" || b.Bucket != "" || b.AccessKey != "" || b.SecretKey != ""
}

var (
	// safePath is an absolute path of plain characters, so it can be shown
	// and put in an scp line without surprises.
	safePath = regexp.MustCompile(`^/[A-Za-z0-9._/-]*$`)
	// sshHost is "host" or "user@host" (an ~/.ssh/config alias, a DNS name or
	// an IPv4 address); no leading dash, so it can't become an scp option.
	sshHost = regexp.MustCompile(`^([A-Za-z0-9_][A-Za-z0-9._-]{0,31}@)?[A-Za-z0-9][A-Za-z0-9.-]{0,252}$`)
)

// Validate checks that an enabled configuration is complete and safe.
func (b Backup) Validate() error {
	if b.Dir != "" && (!filepath.IsAbs(b.Dir) || !safePath.MatchString(b.Dir)) {
		return fmt.Errorf("BACKUP_DIR must be an absolute path of letters, digits, '.', '_', '-' and '/'")
	}
	if b.HostDir != "" && (!safePath.MatchString(b.HostDir) || strings.Contains(b.HostDir, "..")) {
		return fmt.Errorf("BACKUP_HOST_DIR must be an absolute path of letters, digits, '.', '_', '-' and '/', without '..'")
	}
	if b.SSHHost != "" && !sshHost.MatchString(b.SSHHost) {
		return fmt.Errorf("BACKUP_SSH_HOST must be a host name or user@host")
	}
	if !b.Enabled() {
		return nil
	}
	if b.S3Enabled() {
		for _, kv := range [][2]string{
			{"BACKUP_S3_ENDPOINT", b.Endpoint}, {"BACKUP_S3_BUCKET", b.Bucket},
			{"BACKUP_S3_ACCESS_KEY", b.AccessKey}, {"BACKUP_S3_SECRET_KEY", b.SecretKey},
		} {
			if kv[1] == "" {
				return fmt.Errorf("%s is required when any BACKUP_S3_* setting is set", kv[0])
			}
		}
	}
	if b.Dir == "" && !b.S3Enabled() {
		return fmt.Errorf("BACKUP_AGE_RECIPIENT is set but there is nowhere to save backups: set BACKUP_DIR (or the BACKUP_S3_* settings)")
	}
	return nil
}

// Version is overridden at build time: -ldflags "-X .../internal/config.Version=...".
var Version = "dev"

// Load reads configuration using getenv (typically os.Getenv). Unset variables get their defaults.
// An invalid value, an incomplete backup configuration, or plain HTTP to the bucket outside test
// mode is an error.
func Load(getenv func(string) string) (Config, error) {
	c := Config{Port: 8080, DBPath: "/data/spend.db", LogLevel: "info", Version: Version}
	if v := getenv("PORT"); v != "" {
		p, err := strconv.Atoi(v)
		if err != nil || p < 1 || p > 65535 {
			return c, fmt.Errorf("invalid PORT %q", v)
		}
		c.Port = p
	}
	c.TestMode = getenv("APP_TEST_MODE") == "1"
	c.Backup = Backup{
		Recipient: getenv("BACKUP_AGE_RECIPIENT"),
		Endpoint:  getenv("BACKUP_S3_ENDPOINT"),
		Bucket:    getenv("BACKUP_S3_BUCKET"),
		Region:    getenv("BACKUP_S3_REGION"),
		AccessKey: getenv("BACKUP_S3_ACCESS_KEY"),
		SecretKey: getenv("BACKUP_S3_SECRET_KEY"),
		Insecure:  getenv("BACKUP_S3_INSECURE") == "1",
		Dir:       strings.TrimRight(getenv("BACKUP_DIR"), "/"),
		HostDir:   strings.TrimRight(getenv("BACKUP_HOST_DIR"), "/"),
		SSHHost:   getenv("BACKUP_SSH_HOST"),
		GroupGID:  -1,
	}
	if v := getenv("BACKUP_GROUP_GID"); v != "" {
		g, err := strconv.Atoi(v)
		if err != nil || g < 0 || g > 1<<31-1 {
			return c, fmt.Errorf("invalid BACKUP_GROUP_GID %q: want a group id number", v)
		}
		c.Backup.GroupGID = g
	}
	if err := c.Backup.Validate(); err != nil {
		return c, err
	}
	// Everything leaving the server is encrypted in transit (AGENTS.md section 8).
	// Snapshots are age-encrypted anyway, but the bucket credentials are not.
	if c.Backup.Insecure && !c.TestMode {
		return c, fmt.Errorf("BACKUP_S3_INSECURE is set, but APP_TEST_MODE is not; refusing plain HTTP to the backup bucket")
	}
	if v := getenv("DB_PATH"); v != "" {
		c.DBPath = v
	}
	for name, dst := range map[string]*ratelimit.Rule{"RATE_LIMIT_PER_IP": &c.RateLimitPerIP, "RATE_LIMIT_PER_USER": &c.RateLimitPerUser, "RATE_LIMIT_LOGIN": &c.RateLimitLogin} {
		if v := getenv(name); v != "" {
			r, err := parseRule(v)
			if err != nil {
				return c, fmt.Errorf("invalid %s %q: want requests-per-second/burst, e.g. 20/40", name, v)
			}
			*dst = r
		}
	}
	if v := getenv("LOG_LEVEL"); v != "" {
		switch v {
		case "debug", "info", "warn", "error":
			c.LogLevel = v
		default:
			return c, fmt.Errorf("invalid LOG_LEVEL %q", v)
		}
	}
	return c, nil
}

// parseRule parses v, "requests-per-second/burst" such as "20/40" or "0.5/3". The rate must be
// above zero and the burst at least 1.
func parseRule(v string) (ratelimit.Rule, error) {
	rate, burst, ok := strings.Cut(v, "/")
	if !ok {
		return ratelimit.Rule{}, fmt.Errorf("no burst")
	}
	r, err := strconv.ParseFloat(rate, 64)
	if err != nil || r <= 0 {
		return ratelimit.Rule{}, fmt.Errorf("bad rate")
	}
	b, err := strconv.Atoi(burst)
	if err != nil || b < 1 {
		return ratelimit.Rule{}, fmt.Errorf("bad burst")
	}
	return ratelimit.Rule{Rate: r, Burst: b}, nil
}
