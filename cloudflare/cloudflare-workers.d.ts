/** The one thing this repository imports from the Workers runtime; its full types are not a dependency. */
declare module 'cloudflare:workers' {
  export abstract class WorkerEntrypoint<Env = unknown> {
    protected env: Env;
  }
}
