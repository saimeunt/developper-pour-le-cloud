# TP 6.1 : l'infrastructure du raccourcisseur.
# Version de départ : un seul bucket, un seul environnement, aucun réglage.

resource "aws_s3_bucket" "liens" {
  bucket = "liens"
}
