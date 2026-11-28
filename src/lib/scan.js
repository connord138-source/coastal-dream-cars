// New scans usually arrive upside down (capture tools use a Y-down convention).
export const DEFAULT_TRANSFORM = { rx: 180, ry: 0, rz: 0, scale: 1, x: 0, y: 0, z: 0 }

// Synthetic test geometry (not a real car) for trying the staff tools before the first scan exists.
export const TEST_SCAN = {
  splat: 'generated:test-model.splat',
  sample: true,
  note: 'Test model, not this car.',
  transform: { rx: 0, ry: 0, rz: 0, scale: 1, x: 0, y: 0, z: 0 },
  views: [
    { name: 'Front corner', pos: [4.4, 1.45, 3.4], target: [0, 0.65, 0] },
    { name: 'Profile', pos: [0, 1.0, 6.2], target: [0, 0.7, 0] },
    { name: 'Front wheel', pos: [2.35, 0.5, 2.1], target: [1.42, 0.4, 0.9] },
  ],
}
