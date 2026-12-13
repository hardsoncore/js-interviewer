import { AttemptSources } from 'src/app/enums/statistics.enum';

export interface Attempt {
  questionId: number;
  source: AttemptSources;
  correctness: number;
  answeredAt: number;
  durationMs: number;
}
