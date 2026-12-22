package backup

import (
	"context"
	"io"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

// S3 is a Bucket on any S3-compatible service (B2, R2, Wasabi, AWS S3).
type S3 struct {
	client *minio.Client
	bucket string
}

// NewS3 connects to the endpoint (host[:port], no scheme). bucket is the bucket name, region may be
// empty, and accessKey and secretKey are the credentials. insecure uses plain HTTP instead of HTTPS
// (test buckets only). Nothing is sent yet, so an unreachable endpoint or a wrong key only shows on
// first use.
func NewS3(endpoint, bucket, region, accessKey, secretKey string, insecure bool) (*S3, error) {
	c, err := minio.New(endpoint, &minio.Options{
		Creds:  credentials.NewStaticV4(accessKey, secretKey, ""),
		Secure: !insecure,
		Region: region,
	})
	if err != nil {
		return nil, err
	}
	return &S3{client: c, bucket: bucket}, nil
}

// Put uploads the size bytes of r to key.
func (b *S3) Put(ctx context.Context, key string, r io.Reader, size int64) error {
	_, err := b.client.PutObject(ctx, b.bucket, key, r, size, minio.PutObjectOptions{ContentType: "application/octet-stream"})
	return err
}

// List returns every object whose key starts with prefix, in all pages.
func (b *S3) List(ctx context.Context, prefix string) ([]Object, error) {
	var out []Object
	for o := range b.client.ListObjects(ctx, b.bucket, minio.ListObjectsOptions{Prefix: prefix, Recursive: true}) {
		if o.Err != nil {
			return nil, o.Err
		}
		out = append(out, Object{Key: o.Key, Size: o.Size})
	}
	return out, nil
}

// Get opens the object at key; the caller closes it. The request is made on the first read, so a
// missing object shows up there and not here.
func (b *S3) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	return b.client.GetObject(ctx, b.bucket, key, minio.GetObjectOptions{})
}

// Delete removes the object at key.
func (b *S3) Delete(ctx context.Context, key string) error {
	return b.client.RemoveObject(ctx, b.bucket, key, minio.RemoveObjectOptions{})
}
