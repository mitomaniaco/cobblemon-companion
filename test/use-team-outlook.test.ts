import {describe, expect, it} from 'vitest';
import {useTeamOutlook} from '../src/features/guide/useTeamOutlook';

describe('useTeamOutlook', () => {
  it('é um controlador de tarefa do guia', () => {
    expect(typeof useTeamOutlook).toBe('function');
  });
});
