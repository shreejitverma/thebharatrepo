/**
 * A copy of small strings taken out of a large one. In V8 a piece cut from a string points into it and keeps all of it in memory, so a list of the
 * canonical URLs of 33,000 pages held 33,000 pages: the build of an archive of 10,000 records ran out of 4 GB (2027-01-01).
 */
export function detach<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
