type Wire<T> = T extends Date
  ? Date
  : T extends (infer U)[]
    ? Wire<U>[]
    : T extends object
      ? {
          [K in keyof T]: K extends 'attributes' | 'address' | 'body'
            ? unknown
            : Wire<T[K]>;
        }
      : T;

export type Returns<Method extends (...args: never[]) => unknown, Response> =
  Awaited<ReturnType<Method>> extends Wire<Response> ? true : false;

export type Assert<T extends true> = T;
