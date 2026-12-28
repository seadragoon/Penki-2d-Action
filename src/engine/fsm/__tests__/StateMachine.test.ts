import { describe, expect, it } from 'vitest';
import { StateMachine } from '../StateMachine';

type TestStateId = 'a' | 'b';

interface TestContext {
  logs: string[];
  elapsed: number;
}

describe('StateMachine', () => {
  it('状態遷移時に onExit → currentStateId更新 → onEnter の順で呼ばれる', () => {
    const ctx: TestContext = { logs: [], elapsed: 0 };
    const fsm = new StateMachine<TestContext, TestStateId>(ctx)
      .register({
        id: 'a',
        onEnter: (c, prev) => c.logs.push(`enter:a(from:${prev ?? 'null'})`),
        onUpdate: (c, dt) => {
          c.elapsed += dt;
        },
        onExit: (c, next) => c.logs.push(`exit:a(to:${next})`),
      })
      .register({
        id: 'b',
        onEnter: (c, prev) => c.logs.push(`enter:b(from:${prev ?? 'null'})`),
        onExit: (c, next) => c.logs.push(`exit:b(to:${next})`),
      });

    expect(fsm.currentStateId).toBeNull();
    expect(fsm.hasState('a')).toBe(true);

    fsm.changeState('a');
    expect(fsm.currentStateId).toBe('a');
    expect(ctx.logs).toEqual(['enter:a(from:null)']);

    // 同一状態への通常遷移は無視される
    fsm.changeState('a');
    expect(ctx.logs).toHaveLength(1);

    // force = true なら再突入する
    fsm.changeState('a', true);
    expect(ctx.logs).toEqual([
      'enter:a(from:null)',
      'exit:a(to:a)',
      'enter:a(from:a)',
    ]);

    fsm.update(0.5);
    expect(ctx.elapsed).toBeCloseTo(0.5);

    fsm.changeState('b');
    expect(fsm.currentStateId).toBe('b');
    expect(ctx.logs.at(-2)).toBe('exit:a(to:b)');
    expect(ctx.logs.at(-1)).toBe('enter:b(from:a)');
  });

  it('未登録の状態へ遷移しようとするとエラーを投げる', () => {
    const fsm = new StateMachine<{ count: number }, 'idle' | 'run'>({ count: 0 }).register({
      id: 'idle',
    });

    expect(() => fsm.changeState('run')).toThrow(/unregistered state "run"/);
  });
});
