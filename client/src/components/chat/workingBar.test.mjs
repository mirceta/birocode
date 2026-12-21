import test from 'node:test';
import assert from 'node:assert/strict';
import { currentStepLabel } from './workingStep.js';

test('no steps → empty', () => {
  assert.equal(currentStepLabel(null), '');
  assert.equal(currentStepLabel([]), '');
});

test('newest running tool step is named with its summary', () => {
  const steps = [
    { kind: 'tool', name: 'Read', summary: 'a.js', status: 'done' },
    { kind: 'tool', name: 'Bash', summary: 'npm test', status: 'running' },
  ];
  assert.equal(currentStepLabel(steps), 'Bash npm test');
});

test('thinking after the last tool is skipped; a finished last tool means no step', () => {
  const steps = [
    { kind: 'tool', name: 'Bash', status: 'running' },
    { kind: 'thinking', text: '...' },
  ];
  assert.equal(currentStepLabel(steps), 'Bash');
  assert.equal(currentStepLabel([{ kind: 'tool', name: 'Read', status: 'done' }]), '');
});
