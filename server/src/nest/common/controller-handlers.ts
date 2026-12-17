import { MetadataScanner } from '@nestjs/core';

/**
 * The method names of a controller class, read the way Nest's router reads
 * them when it mounts the routes: up the prototype chain to Object.prototype,
 * nearest class first, each name once (an override hides the method it
 * overrides), without the constructor and without getters or setters.
 *
 * The boot-time gates walk a controller with this rather than with the class's
 * own property names, because the router also mounts the handlers a class
 * inherits: a gate that saw only the own names would miss every route of a
 * controller whose handlers live on a base class, such as a trip-free twin of
 * a trip route. Read a handler as `ctor.prototype[name]`, which resolves
 * through the chain to the method the router calls.
 */
export function controllerMethodNames(ctor: abstract new (...args: never[]) => unknown): string[] {
  // A scanner per call, because Nest's keeps every prototype it walked in a cache of its own.
  return new MetadataScanner().getAllMethodNames(ctor.prototype);
}
