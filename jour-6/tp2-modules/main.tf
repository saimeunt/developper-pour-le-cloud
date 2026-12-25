# TP 6.2 : à réorganiser. Aujourd'hui, c'est une copie de production/main.tf.

resource "aws_s3_bucket" "apercus" {
  bucket = "liens-apercus"
}

resource "aws_s3_bucket_versioning" "apercus" {
  bucket = aws_s3_bucket.apercus.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_public_access_block" "apercus" {
  bucket                  = aws_s3_bucket.apercus.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket" "sauvegardes" {
  bucket = "liens-sauvegardes"
}

resource "aws_s3_bucket_versioning" "sauvegardes" {
  bucket = aws_s3_bucket.sauvegardes.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_public_access_block" "sauvegardes" {
  bucket                  = aws_s3_bucket.sauvegardes.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
