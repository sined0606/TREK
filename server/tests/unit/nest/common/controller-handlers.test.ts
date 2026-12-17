/**
 * controllerMethodNames (src/nest/common/controller-handlers.ts): the method
 * names the boot-time gates walk, which must be the ones Nest's router mounts,
 * inherited handlers included.
 */
import { controllerMethodNames } from '../../../../src/nest/common/controller-handlers';

import { describe, expect, it } from 'vitest';

class Base {
  shared() {
    return 'base';
  }

  overridden() {
    return 'base';
  }
}

class Sub extends Base {
  own() {
    return 'sub';
  }

  override overridden() {
    return 'sub';
  }
}

class WithAccessor {
  get value(): number {
    throw new Error('the walk read an accessor');
  }

  set value(_next: number) {
    throw new Error('the walk wrote an accessor');
  }

  method() {
    return 'method';
  }
}

describe('controllerMethodNames', () => {
  it('CTLMETHODS-001: lists the own and the inherited methods, nearest class first, without the constructor', () => {
    expect(controllerMethodNames(Base)).toEqual(['shared', 'overridden']);
    expect(controllerMethodNames(Sub)).toEqual(['own', 'overridden', 'shared']);
  });

  it('CTLMETHODS-002: names an overridden method once, and the prototype resolves it to the override', () => {
    const names = controllerMethodNames(Sub);
    expect(names.filter((name) => name === 'overridden')).toHaveLength(1);
    expect(Sub.prototype.overridden).not.toBe(Base.prototype.overridden);
    expect(new Sub().overridden()).toBe('sub');
    expect(Sub.prototype.shared).toBe(Base.prototype.shared);
  });

  it('CTLMETHODS-003: leaves accessors out without reading them, as the router does', () => {
    expect(controllerMethodNames(WithAccessor)).toEqual(['method']);
  });
});
