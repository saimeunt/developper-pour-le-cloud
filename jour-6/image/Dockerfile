# Fourni : OpenTofu, avec ses fournisseurs déjà téléchargés. `tofu init` n'a plus besoin d'Internet.
FROM ghcr.io/opentofu/opentofu:1.13.13-minimal AS tofu

FROM alpine:3.25.1
RUN apk add --no-cache curl
COPY --from=tofu /usr/local/bin/tofu /usr/local/bin/tofu
WORKDIR /telechargement
COPY versions.tf .
RUN mkdir /fournisseurs && TF_PLUGIN_CACHE_DIR=/fournisseurs tofu init -no-color && rm -rf .terraform
COPY tofurc /etc/tofurc
ENV TF_CLI_CONFIG_FILE=/etc/tofurc
WORKDIR /travail
CMD ["sleep", "infinity"]
