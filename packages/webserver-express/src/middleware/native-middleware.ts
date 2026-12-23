import { AbstractMiddleware, Context, REQUEST_PHASE } from '@alliage/webserver';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Func = (...args: any[]) => any;

interface Options<T extends Func> {
  requestPhase?: REQUEST_PHASE;
  applyBefore?: Array<typeof AbstractMiddleware>;
  applyAfter?: Array<typeof AbstractMiddleware>;
   
  args?: (...args: any[]) => [...Parameters<T>] | undefined;
}

export function createNativeMiddleware<T extends Func>(
  nativeMiddleware: T,
  {
    requestPhase = REQUEST_PHASE.PRE_CONTROLLER,
    applyBefore = [],
    applyAfter = [],
    args: argsBuilder,
  }: Options<T> = {},
) {
  return class NativeMiddleware extends AbstractMiddleware {
    public middleware: Func;

    applyBefore = () => applyBefore;

    applyAfter = () => applyAfter;

    getRequestPhase = () => requestPhase;

     
    constructor(...args: any[]) {
      super();
      const middlewareArgs = argsBuilder?.(...args);
      this.middleware = (middlewareArgs ? nativeMiddleware(...middlewareArgs) : nativeMiddleware) as T;

      const applyMiddleware = (context: Context, err?: Error) =>
        new Promise<void>((resolve, reject) => {
          const nativeArgs = [
            context.getRequest().getNativeRequest(),
            context.getResponse().getNativeResponse(),
            // An Express middleware refuses a request by giving an error to "next"
            (nextError?: unknown) => (nextError ? reject(nextError) : resolve()),
          ];
          this.middleware(
            ...(this.middleware.length > 3 && err ? [err, ...nativeArgs] : nativeArgs),
          );
        });
      this.apply =
        this.middleware.length > 3
          ? (context, err) => applyMiddleware(context, err)
          : (context) => applyMiddleware(context);
    }

     /* v8 ignore next */
    async apply(_context: Context, _err?: Error) {}
  };
}
