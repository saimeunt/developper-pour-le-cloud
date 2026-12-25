# TP 6.3 : tout fonctionne, et tout le monde a tous les droits.
resource "aws_s3_bucket" "liens" {
  bucket = "liens-prod"
}

resource "aws_iam_user" "service" {
  for_each = toset(["api", "sauvegarde", "restauration"])
  name     = each.key
}

resource "aws_iam_user_policy" "service" {
  for_each = aws_iam_user.service
  name     = "droits"
  user     = each.value.name

  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "s3:*", Resource = "*" }]
  })
}

variable "mot_de_passe" {
  type        = string
  description = "Le mot de passe de la base."
}

variable "version_mot_de_passe" {
  type        = number
  description = "À augmenter quand le mot de passe change."
  default     = 1
}

resource "aws_secretsmanager_secret" "base" {
  name = "base-prod"
}

resource "aws_secretsmanager_secret_version" "base" {
  secret_id     = aws_secretsmanager_secret.base.id
  secret_string = var.mot_de_passe
}
