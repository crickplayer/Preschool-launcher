// Catalog of skills the MVP tracks, for the parent skill map.
// `levels` names each level in plain language for parents.

export const SKILLS = {
  'read.blend': {
    area: 'read', name: 'Reading words',
    levels: [
      'Letters s a t p i n (pin, tap, sit)',
      'Adds m d (map, dad)',
      'Adds g o (dog, pot)',
      'Adds c k (cat, kid)',
      'Adds e u r (sun, red)',
      'Adds h b f l (hat, bus)',
      'Tricky words in short sentences',
    ],
  },
  'read.case': {
    area: 'read', name: 'Big and little letters',
    levels: ['s a t p i n', 'm d g o c k', 'e u r h b f l', 'All letters'],
  },
  'write.trace': {
    area: 'write', name: 'Writing shapes and letters',
    levels: ['Square and triangle', 'L I T', 'E F H', 'D P B', 'Child’s name', 'Lowercase c a o d'],
  },
  'math.numbers': {
    area: 'math', name: 'Number sense',
    levels: [
      'Count objects to 10', 'See amounts 1–5 at a glance', 'See amounts to 10 (ten-frame)',
      'Which has more?', 'Number bonds to 5', 'Number bonds to 10', 'Adding with objects',
    ],
  },
  'think.patterns': {
    area: 'think', name: 'Patterns and rules',
    levels: ['AB patterns', 'ABB and AAB patterns', 'ABC patterns', 'Sort by one rule', 'Rule switch (color, then shape)'],
  },
  'build.copy': {
    area: 'build', name: 'Building and shapes',
    levels: ['Copy with outline (small)', 'Copy with outline (bigger)', 'Fill the shape', 'Copy from a picture'],
  },
};
