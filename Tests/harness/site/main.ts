import { placeOnEmptyCell } from './placement';

const button = document.querySelector('button');
const score = document.querySelector('output');
if (!button || !score) throw new Error('Fixture markup missing');

let occupied = false;
button.addEventListener('click', () => {
  const placement = placeOnEmptyCell(occupied);
  if (placement.placed) score.value = String(placement.points);
  occupied ||= placement.placed;
});
