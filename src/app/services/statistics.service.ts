import { Injectable, inject } from '@angular/core';
import { Observable, combineLatest } from 'rxjs';
import { map } from 'rxjs/operators';

import { Question, Results } from 'src/app/models/question.model';
import { Attempt } from 'src/app/models/attempt.model';
import {
  AnsweredQuestion,
  DailyActivity,
  DayPeriodActivity,
  ProgressGroup,
  ProgressSummary,
  QuestionActivity,
  UserStatistics,
} from 'src/app/models/statistics.model';
import { QuestionLevels } from 'src/app/enums/questions.enum';
import { AttemptSources, DayPeriods } from 'src/app/enums/statistics.enum';
import { addDays, getDayStart } from 'src/app/utils/day.utils';
import { QuestionsService } from './questions.service';
import { ResultsService } from './results.service';
import { AttemptsService } from './attempts.service';
import { StreakService } from './streak.service';

export const DAILY_ACTIVITY_DAYS = 30;
const TOP_QUESTIONS_LIMIT = 5;
const RECENT_ATTEMPTS_LIMIT = 10;
const FULL_CORRECTNESS = 100;
const DAY_PERIOD_ORDER = [DayPeriods.morning, DayPeriods.afternoon, DayPeriods.evening, DayPeriods.night];

interface QuestionAttemptsSummary {
  attemptsCount: number;
  studyTimeMs: number;
}

@Injectable({
  providedIn: 'root'
})
export class StatisticsService {
  private questionsService = inject(QuestionsService);
  private resultsService = inject(ResultsService);
  private attemptsService = inject(AttemptsService);
  private streakService = inject(StreakService);

  getStatistics(): Observable<UserStatistics> {
    return combineLatest([
      this.questionsService.questions,
      this.resultsService.results,
      this.attemptsService.attempts$,
      this.streakService.streak$,
    ]).pipe(
      map(([questions, results, attempts, currentStreak]) =>
        this._calculateStatistics(questions, results, attempts, currentStreak)
      )
    );
  }

  private _calculateStatistics(
    questions: Question[],
    results: Results[],
    attempts: Attempt[],
    currentStreak: number,
  ): UserStatistics {
    const correctnessByQuestionId = new Map(results.map(result => [Number(result.id), result.correctness]));
    const attemptsSummaryByQuestionId = this._summarizeAttemptsByQuestion(attempts);
    const questionActivities = questions.map(question =>
      this._describeQuestionActivity(question, correctnessByQuestionId, attemptsSummaryByQuestionId)
    );
    const quizAttempts = attempts.filter(attempt => attempt.source === AttemptSources.quiz);
    const activeDayStarts = new Set(attempts.map(attempt => getDayStart(new Date(attempt.answeredAt)).getTime()));

    return {
      overall: this._summarizeProgress(questions, correctnessByQuestionId),
      levelGroups: this._groupByLevel(questions, correctnessByQuestionId),
      categoryGroups: this._groupByCategory(questions, correctnessByQuestionId),
      attemptsCount: attempts.length,
      quizAttemptsCount: quizAttempts.length,
      theoryAttemptsCount: attempts.length - quizAttempts.length,
      averageQuizCorrectness: this._averageCorrectness(quizAttempts),
      studyTimeMs: this._sumStudyTime(attempts),
      averageAttemptDurationMs: this._averageMeasuredDuration(attempts),
      activeDaysCount: activeDayStarts.size,
      currentStreak,
      // The attempts log is younger than the streak counter, so the current streak can be longer than any run found in the log.
      bestStreak: Math.max(currentStreak, this._findLongestRunOfDays(activeDayStarts)),
      dailyActivity: this._buildDailyActivity(attempts),
      dayPeriodActivity: this._buildDayPeriodActivity(attempts),
      weakestQuestions: this._findWeakestQuestions(questionActivities),
      longestStudiedQuestions: this._findLongestStudiedQuestions(questionActivities),
      recentAttempts: this._findRecentAttempts(attempts, questions),
    };
  }

  private _summarizeProgress(questions: Question[], correctnessByQuestionId: Map<number, number>): ProgressSummary {
    let masteredCount = 0;
    let inProgressCount = 0;
    let correctnessSum = 0;

    for (const question of questions) {
      const correctness = correctnessByQuestionId.get(Number(question.id)) ?? 0;
      correctnessSum += correctness;

      if (correctness >= FULL_CORRECTNESS) {
        masteredCount += 1;
      } else if (correctness > 0) {
        inProgressCount += 1;
      }
    }

    const questionsCount = questions.length;
    const averageCorrectness = questionsCount > 0 ? Math.round(correctnessSum / questionsCount) : 0;

    return {
      questionsCount,
      masteredCount,
      inProgressCount,
      notStartedCount: questionsCount - masteredCount - inProgressCount,
      averageCorrectness,
    };
  }

  private _groupByLevel(questions: Question[], correctnessByQuestionId: Map<number, number>): ProgressGroup<QuestionLevels>[] {
    const levelGroups: ProgressGroup<QuestionLevels>[] = [];

    for (const level of Object.values(QuestionLevels)) {
      const levelQuestions = questions.filter(question => question.level === level);
      if (levelQuestions.length === 0) {
        continue;
      }

      levelGroups.push({ name: level, ...this._summarizeProgress(levelQuestions, correctnessByQuestionId) });
    }

    return levelGroups;
  }

  private _groupByCategory(questions: Question[], correctnessByQuestionId: Map<number, number>): ProgressGroup[] {
    const questionsByCategory = new Map<string, Question[]>();

    for (const question of questions) {
      // Some questions in the catalogs have no category. They are collected under an empty name,
      // and the page shows that group as "Other".
      const categoryName: string = question.category || '';
      const categoryQuestions = questionsByCategory.get(categoryName) ?? [];
      categoryQuestions.push(question);
      questionsByCategory.set(categoryName, categoryQuestions);
    }

    const categoryGroups: ProgressGroup[] = [];
    for (const [categoryName, categoryQuestions] of questionsByCategory) {
      categoryGroups.push({ name: categoryName, ...this._summarizeProgress(categoryQuestions, correctnessByQuestionId) });
    }

    return categoryGroups.sort((first, second) => second.questionsCount - first.questionsCount);
  }

  private _summarizeAttemptsByQuestion(attempts: Attempt[]): Map<number, QuestionAttemptsSummary> {
    const summaryByQuestionId = new Map<number, QuestionAttemptsSummary>();

    for (const attempt of attempts) {
      const summary = summaryByQuestionId.get(attempt.questionId) ?? { attemptsCount: 0, studyTimeMs: 0 };
      summary.attemptsCount += 1;
      summary.studyTimeMs += attempt.durationMs;
      summaryByQuestionId.set(attempt.questionId, summary);
    }

    return summaryByQuestionId;
  }

  private _describeQuestionActivity(
    question: Question,
    correctnessByQuestionId: Map<number, number>,
    attemptsSummaryByQuestionId: Map<number, QuestionAttemptsSummary>,
  ): QuestionActivity {
    const id = Number(question.id);
    const attemptsSummary = attemptsSummaryByQuestionId.get(id) ?? { attemptsCount: 0, studyTimeMs: 0 };

    return {
      question,
      correctness: correctnessByQuestionId.get(id) ?? 0,
      attemptsCount: attemptsSummary.attemptsCount,
      studyTimeMs: attemptsSummary.studyTimeMs,
    };
  }

  private _sumStudyTime(attempts: Attempt[]): number {
    let studyTimeMs = 0;
    for (const attempt of attempts) {
      studyTimeMs += attempt.durationMs;
    }
    return studyTimeMs;
  }

  private _averageCorrectness(attempts: Attempt[]): number {
    if (attempts.length === 0) {
      return 0;
    }

    let correctnessSum = 0;
    for (const attempt of attempts) {
      correctnessSum += attempt.correctness;
    }
    return Math.round(correctnessSum / attempts.length);
  }

  // Attempts saved without a recorded start have a duration of zero.
  // They would pull the average down, so only attempts with a measured duration are counted.
  private _averageMeasuredDuration(attempts: Attempt[]): number {
    const measuredAttempts = attempts.filter(attempt => attempt.durationMs > 0);
    if (measuredAttempts.length === 0) {
      return 0;
    }

    return Math.round(this._sumStudyTime(measuredAttempts) / measuredAttempts.length);
  }

  private _findLongestRunOfDays(activeDayStarts: Set<number>): number {
    let longestRun = 0;

    for (const dayStart of activeDayStarts) {
      const previousDayStart = addDays(new Date(dayStart), -1).getTime();
      const startsNewRun = !activeDayStarts.has(previousDayStart);
      if (!startsNewRun) {
        continue;
      }

      let runLength = 1;
      let nextDay = addDays(new Date(dayStart), 1);
      while (activeDayStarts.has(nextDay.getTime())) {
        runLength += 1;
        nextDay = addDays(nextDay, 1);
      }

      longestRun = Math.max(longestRun, runLength);
    }

    return longestRun;
  }

  // Returns one entry per calendar day, the oldest first and today last, including days without activity.
  private _buildDailyActivity(attempts: Attempt[]): DailyActivity[] {
    const todayStart = getDayStart(new Date());
    const dailyActivity: DailyActivity[] = [];
    const activityByDayStart = new Map<number, DailyActivity>();

    for (let daysAgo = DAILY_ACTIVITY_DAYS - 1; daysAgo >= 0; daysAgo--) {
      const day: DailyActivity = { dayStart: addDays(todayStart, -daysAgo), attemptsCount: 0, studyTimeMs: 0 };
      dailyActivity.push(day);
      activityByDayStart.set(day.dayStart.getTime(), day);
    }

    for (const attempt of attempts) {
      const day = activityByDayStart.get(getDayStart(new Date(attempt.answeredAt)).getTime());
      // attempts older than the shown period have no day to be added to
      if (!day) {
        continue;
      }

      day.attemptsCount += 1;
      day.studyTimeMs += attempt.durationMs;
    }

    return dailyActivity;
  }

  private _buildDayPeriodActivity(attempts: Attempt[]): DayPeriodActivity[] {
    const attemptsCountByPeriod = new Map<DayPeriods, number>();

    for (const attempt of attempts) {
      const period = this._getDayPeriod(new Date(attempt.answeredAt).getHours());
      const previousCount = attemptsCountByPeriod.get(period) ?? 0;
      attemptsCountByPeriod.set(period, previousCount + 1);
    }

    return DAY_PERIOD_ORDER.map(period => ({ period, attemptsCount: attemptsCountByPeriod.get(period) ?? 0 }));
  }

  private _getDayPeriod(hour: number): DayPeriods {
    if (hour < 6) return DayPeriods.night;
    if (hour < 12) return DayPeriods.morning;
    if (hour < 18) return DayPeriods.afternoon;
    return DayPeriods.evening;
  }

  // Questions that were started but not finished, the lowest result first.
  private _findWeakestQuestions(questionActivities: QuestionActivity[]): QuestionActivity[] {
    const startedQuestions = questionActivities.filter(activity => {
      const isStarted = activity.correctness > 0;
      const isMastered = activity.correctness >= FULL_CORRECTNESS;
      return isStarted && !isMastered;
    });

    return startedQuestions
      .sort((first, second) => first.correctness - second.correctness)
      .slice(0, TOP_QUESTIONS_LIMIT);
  }

  private _findLongestStudiedQuestions(questionActivities: QuestionActivity[]): QuestionActivity[] {
    return questionActivities
      .filter(activity => activity.studyTimeMs > 0)
      .sort((first, second) => second.studyTimeMs - first.studyTimeMs)
      .slice(0, TOP_QUESTIONS_LIMIT);
  }

  // Returns the newest attempts first. An attempt whose question was later removed
  // from the catalog has nothing to show, so it is skipped.
  private _findRecentAttempts(attempts: Attempt[], questions: Question[]): AnsweredQuestion[] {
    const questionById = new Map(questions.map(question => [Number(question.id), question]));
    const recentAttempts: AnsweredQuestion[] = [];

    for (let index = attempts.length - 1; index >= 0; index--) {
      if (recentAttempts.length === RECENT_ATTEMPTS_LIMIT) {
        break;
      }

      const attempt = attempts[index];
      const question = questionById.get(attempt.questionId);
      if (question) {
        recentAttempts.push({ attempt, question });
      }
    }

    return recentAttempts;
  }
}
