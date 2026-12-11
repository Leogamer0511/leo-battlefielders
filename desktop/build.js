const fs = require('fs');
const path = require('path');
const packager = require('@electron/packager');

const IDIOMAS = new Set(['en-US.pak', 'pt-BR.pak', 'pt-PT.pak']);

function limparLocais(dir) {
  const loc = path.join(dir, 'locales');
  if (!fs.existsSync(loc)) return;
  for (const f of fs.readdirSync(loc)) {
    if (!IDIOMAS.has(f)) fs.unlinkSync(path.join(loc, f));
  }
}

const ELETRON = '33.2.0';
const jogos = [
  { arquivo: 'battlefielders.html', nome: 'Battlefielders-2D', titulo: 'Battlefielders 2D' },
  { arquivo: 'battlefielders-3d.html', nome: 'Battlefielders-3D', titulo: 'Battlefielders 3D' }
];

(async () => {
  const raiz = path.join(__dirname, '..');
  const tmp = path.join(__dirname, '.tmp');
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const j of jogos) {
    const dir = path.join(tmp, j.nome);
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(raiz, j.arquivo), path.join(dir, 'game.html'));
    fs.copyFileSync(path.join(__dirname, 'main.js'), path.join(dir, 'main.js'));
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: j.nome.toLowerCase(), version: '1.0.0', main: 'main.js' }, null, 2)
    );
    const saida = await packager({
      dir,
      out: path.join(raiz, 'dist'),
      name: j.nome,
      platform: 'win32',
      arch: 'x64',
      electronVersion: ELETRON,
      overwrite: true,
      appCopyright: 'Battlefielders',
      win32metadata: { FileDescription: j.titulo, ProductName: j.titulo }
    });
    for (const pasta of saida) limparLocais(pasta);
    console.log('Gerado em:', saida.join(', '));
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('OK — exe(s) na pasta dist/');
})().catch(e => { console.error(e); process.exit(1) });
