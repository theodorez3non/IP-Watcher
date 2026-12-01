import { EMPTY_STATE } from '../src/core/types';

test('empty state starts in checking status', () => {
  expect(EMPTY_STATE.status).toBe('checking');
});
