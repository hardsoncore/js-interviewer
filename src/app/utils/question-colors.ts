import { Colors } from 'src/app/enums/app.enum';
import { QuestionLevels } from 'src/app/enums/questions.enum';

export function getLevelColor(level: QuestionLevels): Colors {
  if (level === QuestionLevels.junior) return Colors.success;
  if (level === QuestionLevels.middle) return Colors.warning;
  return Colors.danger;
}

export function getProgressColor(percent: number): Colors {
  if (percent < 33) return Colors.danger;
  if (percent < 66) return Colors.warning;
  return Colors.success;
}
