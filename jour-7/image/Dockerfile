# Fourni : une machine qui exécute les workflows de GitHub Actions sur votre poste, grâce à `act`.
# Construire, depuis le dossier des exercices : node jour-7/atelier.ts preparer
FROM docker:29-cli AS docker

FROM node:24-slim
# L'image « slim » n'a ni git, ni curl, ni autorités de certification.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git && rm -rf /var/lib/apt/lists/*
RUN case "$(uname -m)" in x86_64) a=x86_64 n=x64 ;; *) a=arm64 n=arm64 ;; esac \
 && curl -fsSL "https://github.com/nektos/act/releases/download/v0.2.99/act_Linux_$a.tar.gz" | tar -xz -C /usr/local/bin act \
 && v="$(node -p process.versions.node)" \
 && mkdir -p "/opt/hostedtoolcache/node/$v" \
 && ln -s /usr/local "/opt/hostedtoolcache/node/$v/$n" \
 && touch "/opt/hostedtoolcache/node/$v/$n.complete"
# Les actions courantes et les dépendances du projet, pour ne plus rien télécharger ensuite.
RUN for action in checkout setup-node; do \
      git clone -q --depth 1 -b v7 -c advice.detachedHead=false "https://github.com/actions/$action" "/root/.cache/act/actions-$action@v7"; \
    done
COPY --from=docker /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx
ENV RUNNER_TOOL_CACHE=/opt/hostedtoolcache AGENT_TOOLSDIRECTORY=/opt/hostedtoolcache NPM_CONFIG_AUDIT=false NPM_CONFIG_FUND=false NPM_CONFIG_UPDATE_NOTIFIER=false
COPY projet/package.json projet/package-lock.json /tmp/dependances/
RUN cd /tmp/dependances && npm ci && rm -rf /tmp/dependances
CMD ["sleep", "infinity"]
