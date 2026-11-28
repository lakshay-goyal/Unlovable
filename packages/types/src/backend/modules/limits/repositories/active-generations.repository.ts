export interface ActiveGenerationsRepository {
  countActiveGenerationsForUser(userId: string): Promise<number>;
}
