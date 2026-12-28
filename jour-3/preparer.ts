/**
 * Prépare le cluster du jour 3 : `node jour-3/preparer.ts`, depuis le dossier des exercices.
 *
 * Crée un cluster Kubernetes local avec kind (nommé « cours »), construit vos deux images du jour 2, les charge
 * dans le cluster et installe metrics-server. Peut être relancé sans risque, par exemple après avoir modifié une image.
 * Tout supprimer : `kind delete cluster --name cours`.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CLUSTER = "cours";
const NODE_IMAGE = "kindest/node:v1.36.4@sha256:099e049362a1526b2db71494e1947aae99bd16290d7c895f2b7ea312e3cbfaed";
const METRICS_SERVER = "https://github.com/kubernetes-sigs/metrics-server/releases/download/v0.9.2/components.yaml";
const IMAGES = { "api-liens:1.0": "tp1-image-api", "redirecteur:1.0": "tp2-image-rust" };

const STORAGE_IMAGE = "valkey/valkey:9-alpine";

const day2 = join(import.meta.dirname, "../jour-2");

function run(command: string, args: string[], quiet = false): string {
  const { status, stdout, error } = spawnSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", quiet ? "ignore" : "inherit"] });
  if (error) {
    console.error(`La commande « ${command} » est introuvable. Voir l'installation dans jour-3/README.md.`);
    process.exit(1);
  }
  if (status !== 0) {
    console.error(`Échec de : ${command} ${args.join(" ")}\n${stdout}`);
    process.exit(1);
  }
  return stdout.trim();
}
const kubectl = (...args: string[]) => run("kubectl", ["--context", `kind-${CLUSTER}`, ...args]);

// Sans délai, un moteur figé laisserait ce programme muet.
const engine = spawnSync("docker", ["version", "--format", "{{.Server.Version}}"], { encoding: "utf8", timeout: 30_000, killSignal: "SIGKILL" });
if (engine.status !== 0) {
  const missing = engine.error && "code" in engine.error && engine.error.code === "ENOENT";
  console.error(missing ? "La commande « docker » est introuvable. Docker est-il installé ?" : `Docker ne répond pas : est-il lancé ?\n${engine.stderr ?? ""}`);
  process.exit(1);
}

if (run("kind", ["get", "clusters"], true).split("\n").includes(CLUSTER)) run("kind", ["export", "kubeconfig", "--name", CLUSTER], true);
else run("kind", ["create", "cluster", "--name", CLUSTER, "--image", NODE_IMAGE, "--wait", "120s"]);

for (const [image, dir] of Object.entries(IMAGES)) {
  console.log(`Image ${image}…`);
  run("docker", ["build", "--quiet", "--provenance=false", "-t", image, join(day2, dir)]);
}
const missing = spawnSync("docker", ["image", "inspect", STORAGE_IMAGE], { stdio: "ignore" }).status !== 0;
if (missing) run("docker", ["pull", "--quiet", STORAGE_IMAGE]);
run("kind", ["load", "docker-image", ...Object.keys(IMAGES), "--name", CLUSTER]);
// Image publiée pour plusieurs architectures : quand Docker utilise le magasin d'images de containerd,
// « kind load docker-image » échoue sur elle. On charge donc une archive de la seule architecture du poste.
const platform = run("docker", ["version", "--format", "{{.Server.Os}}/{{.Server.Arch}}"], true).trim();
const scratch = mkdtempSync(join(tmpdir(), "cours-"));
process.on("exit", () => rmSync(scratch, { recursive: true, force: true }));
const archive = join(scratch, "stockage.tar");
// « docker save --platform » n'existe qu'à partir de Docker 28 : sinon, on charge l'image telle quelle.
const saved = spawnSync("docker", ["save", "--platform", platform, "-o", archive, STORAGE_IMAGE], { stdio: "ignore" }).status === 0;
if (saved) run("kind", ["load", "image-archive", archive, "--name", CLUSTER]);
else run("kind", ["load", "docker-image", STORAGE_IMAGE, "--name", CLUSTER]);

// metrics-server mesure le processeur et la mémoire des pods : nécessaire à la montée en charge automatique.
kubectl("apply", "-f", METRICS_SERVER);
// Dans kind, les certificats des nœuds sont auto-signés.
const args = kubectl("get", "deployment", "metrics-server", "-n", "kube-system", "-o", "jsonpath={.spec.template.spec.containers[0].args}");
if (!args.includes("--kubelet-insecure-tls")) {
  kubectl("patch", "deployment", "metrics-server", "-n", "kube-system", "--type=json", "-p", '[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]');
}
kubectl("rollout", "status", "deployment/metrics-server", "-n", "kube-system", "--timeout=180s");
console.log(`\nCluster prêt. Vérifiez avec : kubectl --context kind-${CLUSTER} get nodes`);
