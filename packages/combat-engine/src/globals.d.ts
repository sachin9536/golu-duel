/**
 * `structuredClone` is a standard global in every supported runtime (Node >= 17, all modern
 * browsers) but is declared only in the DOM/Node lib typings, which the pure engine does not load.
 */
declare function structuredClone<T>(value: T): T;
