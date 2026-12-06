const fs = require('fs');
const path = require('path');

// Keep the greatest published flower/bud number, never the count of rows.
function readFlowerSequences(src) {
  const file = path.join(src, 'flower-sequences.json');
  const baseline = fs.readFileSync(file, 'utf8');
  const {schemaVersion, plants} = JSON.parse(baseline);
  if (schemaVersion !== 1 || !plants || Array.isArray(plants) || typeof plants !== 'object')
    throw Error('总表花序格式错误');
  const numbers = new Map();
  function add(rawId, rawNumber) {
    const id = String(rawId ?? '').normalize('NFKC').trim(), number = Number(rawNumber);
    if (!/^\d+(?:\(\d+\))?$/.test(id) || !Number.isSafeInteger(number) || number < 1) return false;
    numbers.set(id, Math.max(numbers.get(id) || 0, number));
    return true;
  }
  for (const [id, number] of Object.entries(plants))
    if (!Number.isSafeInteger(number) || !add(id, number)) throw Error('总表花序无效：' + id);
  const history = path.join(src, 'batches');
  const batches = ['daily-tasks.json', ...(fs.existsSync(history) ? fs.readdirSync(history)
    .filter(file => /^\d{4}-\d{2}-\d{2}\.json$/.test(file)).sort().map(file => path.join('batches', file)) : [])];
  for (const file of batches) {
    const data = JSON.parse(fs.readFileSync(path.join(src, file), 'utf8'));
    for (const t of data.tasks) if (t.recordType !== 'plant') add(t.id, t.flower);
  }
  return Object.fromEntries(numbers);
}
module.exports = {readFlowerSequences};
