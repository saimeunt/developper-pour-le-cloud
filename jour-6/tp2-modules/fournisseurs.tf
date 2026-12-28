# Fourni, ne pas modifier.
terraform {
  required_providers {
    aws    = { source = "hashicorp/aws", version = "6.75.0" }
    google = { source = "hashicorp/google", version = "8.12.0" }
  }
}

# AWS, simulé sur votre machine. Pour le vrai AWS, il suffirait de retirer tout ce qui suit « region ».
provider "aws" {
  region                      = "eu-west-3"
  access_key                  = "test"
  secret_key                  = "test"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true
  s3_use_path_style           = true

  endpoints {
    dynamodb       = "http://aws:5000"
    iam            = "http://aws:5000"
    s3             = "http://aws:5000"
    secretsmanager = "http://aws:5000"
    sns            = "http://aws:5000"
    sqs            = "http://aws:5000"
    sts            = "http://aws:5000"
  }
}

# Google Cloud, simulé lui aussi. Pour le vrai, garder seulement « project ».
provider "google" {
  project                 = "cours"
  access_token            = "test"
  storage_custom_endpoint = "http://gcp:4443/storage/v1/"
}
