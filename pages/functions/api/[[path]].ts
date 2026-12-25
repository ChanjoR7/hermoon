/** Hands /api over to the server, which has no address of its own. */
export const onRequest = ({ request, env }: { request: Request; env: { SERVER: { fetch(r: Request): Promise<Response> } } }) => env.SERVER.fetch(request);
