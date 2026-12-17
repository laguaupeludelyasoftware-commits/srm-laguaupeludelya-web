export async function readAvailability(response: Response) {
  const starts: string[] = await response.json();
  const recommended = response.headers.get('X-Recommended-Starts')?.split(',') ?? [];
  return { starts, recommended };
}
