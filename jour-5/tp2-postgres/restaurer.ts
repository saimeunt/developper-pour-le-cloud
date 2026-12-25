/**
 * TP 5.2 : restaure une sauvegarde dans une base neuve.
 *
 *   node restaurer.ts <fichier> <nouvelle base>
 */
const [file, database] = process.argv.slice(2);
if (!file || !database) {
  console.error("Usage : node restaurer.ts <fichier> <nouvelle base>");
  process.exit(1);
}

console.error("À écrire");
process.exit(1);
