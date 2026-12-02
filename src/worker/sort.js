const Big = require('big.js');

function sortRows(rows, column, direction) {
  if (!Number.isSafeInteger(column) || column < 0 || !['asc', 'desc'].includes(direction)) {
    throw new Error('El orden solicitado no es válido.');
  }
  const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
  const rank = (value) => typeof value === 'number' || value?.type === 'number' ? 0 :
    typeof value === 'boolean' ? 1 : 2;
  return rows.map((row, index) => ({ row, index })).sort((a, b) => {
    const left = a.row[column];
    const right = b.row[column];
    const leftEmpty = left == null || left === '';
    const rightEmpty = right == null || right === '';
    if (leftEmpty !== rightEmpty) return leftEmpty ? 1 : -1;
    if (leftEmpty) return a.index - b.index;
    const leftRank = rank(left);
    const rightRank = rank(right);
    let comparison = leftRank - rightRank;
    if (!comparison) {
      if (leftRank === 0 && (left?.type === 'number' || right?.type === 'number')) {
        comparison = new Big(left?.type === 'number' ? left.value : left)
          .cmp(new Big(right?.type === 'number' ? right.value : right));
      } else if (leftRank === 0) comparison = left < right ? -1 : left > right ? 1 : 0;
      else if (leftRank === 1) comparison = Number(left) - Number(right);
      else if (left?.type === 'date' && right?.type === 'date') comparison = left.value.localeCompare(right.value);
      else comparison = collator.compare(String(left), String(right));
    }
    return comparison * (direction === 'asc' ? 1 : -1) || a.index - b.index;
  }).map(({ row }) => row);
}

module.exports = { sortRows };
