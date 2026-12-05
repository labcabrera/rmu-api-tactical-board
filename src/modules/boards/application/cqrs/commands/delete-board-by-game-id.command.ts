/** The tactical game is gone (workspace spec 108): its board goes with it. */
export class DeleteBoardByGameIdCommand {
  constructor(public readonly gameId: string) {}
}
