import { QuestionLevels } from 'src/app/enums/questions.enum';
import { DayPeriods } from 'src/app/enums/statistics.enum';
import { Attempt } from './attempt.model';
import { Question } from './question.model';

export interface ProgressSummary {
  questionsCount: number;
  masteredCount: number;
  inProgressCount: number;
  notStartedCount: number;
  averageCorrectness: number;
}

export interface ProgressGroup<GroupName extends string = string> extends ProgressSummary {
  name: GroupName;
}

export interface DailyActivity {
  dayStart: Date;
  attemptsCount: number;
  studyTimeMs: number;
}

export interface DayPeriodActivity {
  period: DayPeriods;
  attemptsCount: number;
}

export interface QuestionActivity {
  question: Question;
  correctness: number;
  attemptsCount: number;
  studyTimeMs: number;
}

export interface AnsweredQuestion {
  attempt: Attempt;
  question: Question;
}

export interface UserStatistics {
  overall: ProgressSummary;
  levelGroups: ProgressGroup<QuestionLevels>[];
  categoryGroups: ProgressGroup[];
  attemptsCount: number;
  quizAttemptsCount: number;
  theoryAttemptsCount: number;
  averageQuizCorrectness: number;
  studyTimeMs: number;
  averageAttemptDurationMs: number;
  activeDaysCount: number;
  currentStreak: number;
  bestStreak: number;
  dailyActivity: DailyActivity[];
  dayPeriodActivity: DayPeriodActivity[];
  weakestQuestions: QuestionActivity[];
  longestStudiedQuestions: QuestionActivity[];
  recentAttempts: AnsweredQuestion[];
}
