import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, inject } from '@angular/core';
import { NavigationExtras, Router } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import type { SegmentCustomEvent } from '@ionic/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { Languages } from 'src/app/enums/app.enum';
import { AttemptSources, DayPeriods } from 'src/app/enums/statistics.enum';
import { QueryParams } from 'src/app/models/app.model';
import { Attempt } from 'src/app/models/attempt.model';
import { DailyActivity, UserStatistics } from 'src/app/models/statistics.model';
import { AppService } from 'src/app/services/app.service';
import { MAX_COUNTED_ATTEMPT_DURATION_MS } from 'src/app/services/attempts.service';
import { DAILY_ACTIVITY_DAYS, StatisticsService } from 'src/app/services/statistics.service';
import { addDays, getDayStart } from 'src/app/utils/day.utils';
import { getLevelColor, getProgressColor } from 'src/app/utils/question-colors';

interface KpiCard {
  icon: string;
  color: string;
  value: string;
  labelKey: string;
  caption?: string;
}

interface ActivityBar {
  dayStart: number;
  shortLabel: string;
  fullLabel: string;
  heightPercent: number;
  attemptsCount: number;
  studyTimeMs: number;
  isToday: boolean;
}

interface ActivitySummary {
  title: string;
  studyTimeMs: number;
  attemptsCount: number;
}

interface DayPeriodView {
  icon: string;
  color: string;
  labelKey: string;
  busiestKey: string;
}

interface AttemptSourceView {
  icon: string;
  color: string;
  labelKey: string;
}

const WEEK_DAYS = 7;
const RING_RADIUS = 52;
const MS_IN_SECOND = 1000;
const SECONDS_IN_MINUTE = 60;
const SECONDS_IN_HOUR = 3600;
const NO_VALUE = '—';

// A day with very little study time still gets a visible bar, so it does not look like a day without activity.
const MIN_ACTIVE_BAR_PERCENT = 6;

const LOCALE_BY_LANGUAGE: Record<Languages, string> = {
  [Languages.eng]: 'en',
  [Languages.ukr]: 'uk',
  [Languages.rus]: 'ru',
};

const DAY_PERIOD_VIEWS: Record<DayPeriods, DayPeriodView> = {
  [DayPeriods.morning]: {
    icon: 'partly-sunny',
    color: 'warning',
    labelKey: 'STATISTICS.DAY_PERIODS.MORNING',
    busiestKey: 'STATISTICS.DAY_PERIODS.BUSIEST_MORNING',
  },
  [DayPeriods.afternoon]: {
    icon: 'sunny',
    color: 'secondary',
    labelKey: 'STATISTICS.DAY_PERIODS.AFTERNOON',
    busiestKey: 'STATISTICS.DAY_PERIODS.BUSIEST_AFTERNOON',
  },
  [DayPeriods.evening]: {
    icon: 'cloudy-night',
    color: 'tertiary',
    labelKey: 'STATISTICS.DAY_PERIODS.EVENING',
    busiestKey: 'STATISTICS.DAY_PERIODS.BUSIEST_EVENING',
  },
  [DayPeriods.night]: {
    icon: 'moon',
    color: 'primary',
    labelKey: 'STATISTICS.DAY_PERIODS.NIGHT',
    busiestKey: 'STATISTICS.DAY_PERIODS.BUSIEST_NIGHT',
  },
};

const ATTEMPT_SOURCE_VIEWS: Record<AttemptSources, AttemptSourceView> = {
  [AttemptSources.quiz]: { icon: 'mic', color: 'primary', labelKey: 'STATISTICS.SOURCE.QUIZ' },
  [AttemptSources.theory]: { icon: 'book', color: 'success', labelKey: 'STATISTICS.SOURCE.THEORY' },
};

@Component({
    selector: 'app-statistics',
    templateUrl: './statistics.page.html',
    styleUrls: ['./statistics.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [IonicModule, TranslatePipe]
})
export class StatisticsPage implements OnInit, OnDestroy {
  private router = inject(Router);
  private statisticsService = inject(StatisticsService);
  private translate = inject(TranslateService);
  private appService = inject(AppService);

  readonly ringRadius = RING_RADIUS;
  readonly ringCircumference = 2 * Math.PI * RING_RADIUS;
  readonly activityRangeOptions = [WEEK_DAYS, DAILY_ACTIVITY_DAYS];
  readonly dayPeriodViews = DAY_PERIOD_VIEWS;
  readonly attemptSourceViews = ATTEMPT_SOURCE_VIEWS;
  readonly maxCountedAttemptMinutes = MAX_COUNTED_ATTEMPT_DURATION_MS / MS_IN_SECOND / SECONDS_IN_MINUTE;
  readonly levelColor = getLevelColor;
  readonly progressColor = getProgressColor;

  statistics: UserStatistics | null = null;
  kpiCards: KpiCard[] = [];
  selectedRangeDays = WEEK_DAYS;
  activityBars: ActivityBar[] = [];
  selectedBar: ActivityBar | null = null;
  activitySummary: ActivitySummary | null = null;
  busiestPeriod: DayPeriods | null = null;
  maxPeriodAttemptsCount = 0;

  private locale = LOCALE_BY_LANGUAGE[this.appService.language];
  private destroy$ = new Subject<void>();

  get ringDashOffset(): number {
    const averageCorrectness = this.statistics?.overall.averageCorrectness ?? 0;
    return this.ringCircumference * (1 - averageCorrectness / 100);
  }

  get isWeekRange(): boolean {
    return this.selectedRangeDays <= WEEK_DAYS;
  }

  ngOnInit(): void {
    this.statisticsService.getStatistics().pipe(takeUntil(this.destroy$)).subscribe(statistics => {
      this.statistics = statistics;
      this.kpiCards = this._buildKpiCards(statistics);
      this._updateDayPeriods(statistics);
      this._updateActivityChart();
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  public selectRange(event: SegmentCustomEvent): void {
    this.selectedRangeDays = Number(event.detail.value);
    this.selectedBar = null;
    this._updateActivityChart();
  }

  public toggleBar(bar: ActivityBar): void {
    // A second tap on the selected bar returns the summary to the whole period.
    const isSelectedBar = this.selectedBar?.dayStart === bar.dayStart;
    this.selectedBar = isSelectedBar ? null : bar;
    this._updateActivitySummary();
  }

  public shareOfQuestions(questionsCount: number): number {
    const totalQuestionsCount = this.statistics?.overall.questionsCount ?? 0;
    if (totalQuestionsCount === 0) {
      return 0;
    }
    return questionsCount / totalQuestionsCount * 100;
  }

  public periodBarPercent(attemptsCount: number): number {
    if (this.maxPeriodAttemptsCount === 0) {
      return 0;
    }
    return attemptsCount / this.maxPeriodAttemptsCount * 100;
  }

  public formatDuration(durationMs: number): string {
    const totalSeconds = Math.round(durationMs / MS_IN_SECOND);
    const hours = Math.floor(totalSeconds / SECONDS_IN_HOUR);
    const minutes = Math.floor((totalSeconds % SECONDS_IN_HOUR) / SECONDS_IN_MINUTE);
    const seconds = totalSeconds % SECONDS_IN_MINUTE;

    if (hours > 0) {
      return this.translate.instant('STATISTICS.DURATION.HOURS_MINUTES', { hours, minutes });
    }
    if (minutes > 0 && seconds === 0) {
      return this.translate.instant('STATISTICS.DURATION.MINUTES', { minutes });
    }
    if (minutes > 0) {
      return this.translate.instant('STATISTICS.DURATION.MINUTES_SECONDS', { minutes, seconds });
    }
    return this.translate.instant('STATISTICS.DURATION.SECONDS', { seconds });
  }

  // Builds one line such as "Quiz · 80% · 1 min 20 s · Today, 14:32".
  public describeAttempt(attempt: Attempt): string {
    const descriptionParts: string[] = [
      this.translate.instant(ATTEMPT_SOURCE_VIEWS[attempt.source].labelKey),
      `${attempt.correctness}%`,
    ];

    // An attempt saved without a recorded start has no duration to show.
    if (attempt.durationMs > 0) {
      descriptionParts.push(this.formatDuration(attempt.durationMs));
    }

    descriptionParts.push(this._formatAnsweredAt(attempt.answeredAt));
    return descriptionParts.join(' · ');
  }

  public openQuestion(questionId: number): void {
    const navigationExtras: NavigationExtras = {
      queryParams: {
        questionId,
      } as QueryParams
    };

    this.router.navigate(['tabs/questions/question-info'], navigationExtras);
  }

  private _buildKpiCards(statistics: UserStatistics): KpiCard[] {
    const hasMeasuredAttempts = statistics.averageAttemptDurationMs > 0;
    const hasQuizAttempts = statistics.quizAttemptsCount > 0;

    return [
      {
        icon: 'time',
        color: 'primary',
        value: this.formatDuration(statistics.studyTimeMs),
        labelKey: 'STATISTICS.KPI.STUDY_TIME',
      },
      {
        icon: 'chatbubbles',
        color: 'secondary',
        value: String(statistics.attemptsCount),
        labelKey: 'STATISTICS.KPI.ANSWERS',
        caption: this.translate.instant('STATISTICS.KPI.ANSWERS_SPLIT', {
          quiz: statistics.quizAttemptsCount,
          theory: statistics.theoryAttemptsCount,
        }),
      },
      {
        icon: 'stopwatch',
        color: 'tertiary',
        value: hasMeasuredAttempts ? this.formatDuration(statistics.averageAttemptDurationMs) : NO_VALUE,
        labelKey: 'STATISTICS.KPI.AVERAGE_TIME',
      },
      {
        icon: 'checkmark-done',
        color: 'success',
        value: hasQuizAttempts ? `${statistics.averageQuizCorrectness}%` : NO_VALUE,
        labelKey: 'STATISTICS.KPI.QUIZ_SCORE',
      },
      {
        icon: 'calendar',
        color: 'danger',
        value: String(statistics.activeDaysCount),
        labelKey: 'STATISTICS.KPI.ACTIVE_DAYS',
      },
      {
        icon: 'flame',
        color: 'warning',
        value: String(statistics.bestStreak),
        labelKey: 'STATISTICS.KPI.BEST_STREAK',
        caption: this.translate.instant('STATISTICS.KPI.CURRENT_STREAK', { count: statistics.currentStreak }),
      },
    ];
  }

  private _updateDayPeriods(statistics: UserStatistics): void {
    let busiestPeriod: DayPeriods | null = null;
    let maxAttemptsCount = 0;

    for (const periodActivity of statistics.dayPeriodActivity) {
      if (periodActivity.attemptsCount > maxAttemptsCount) {
        maxAttemptsCount = periodActivity.attemptsCount;
        busiestPeriod = periodActivity.period;
      }
    }

    this.busiestPeriod = busiestPeriod;
    this.maxPeriodAttemptsCount = maxAttemptsCount;
  }

  private _updateActivityChart(): void {
    if (!this.statistics) {
      return;
    }

    const visibleDays = this.statistics.dailyActivity.slice(-this.selectedRangeDays);
    let maxStudyTimeMs = 0;
    for (const day of visibleDays) {
      maxStudyTimeMs = Math.max(maxStudyTimeMs, day.studyTimeMs);
    }

    this.activityBars = visibleDays.map((day, index) => {
      const daysFromToday = visibleDays.length - 1 - index;

      return {
        dayStart: day.dayStart.getTime(),
        shortLabel: this._formatBarLabel(day.dayStart, daysFromToday),
        fullLabel: day.dayStart.toLocaleDateString(this.locale, { weekday: 'short', day: 'numeric', month: 'long' }),
        heightPercent: this._calculateBarHeight(day, maxStudyTimeMs),
        attemptsCount: day.attemptsCount,
        studyTimeMs: day.studyTimeMs,
        isToday: daysFromToday === 0,
      };
    });

    // New statistics rebuild the bars, so the selection is moved to the new bar of the same day.
    const selectedDayStart = this.selectedBar?.dayStart;
    this.selectedBar = this.activityBars.find(bar => bar.dayStart === selectedDayStart) ?? null;
    this._updateActivitySummary();
  }

  private _formatBarLabel(dayStart: Date, daysFromToday: number): string {
    if (this.isWeekRange) {
      return dayStart.toLocaleDateString(this.locale, { weekday: 'short' });
    }

    // Thirty labels do not fit under narrow bars, so only every seventh day, counted back from today, is labeled.
    const isLabeledDay = daysFromToday % WEEK_DAYS === 0;
    if (!isLabeledDay) {
      return '';
    }
    return String(dayStart.getDate());
  }

  private _calculateBarHeight(day: DailyActivity, maxStudyTimeMs: number): number {
    if (day.attemptsCount === 0) {
      return 0;
    }
    // The day has answers, but none of them has a measured duration.
    if (maxStudyTimeMs === 0) {
      return MIN_ACTIVE_BAR_PERCENT;
    }

    const heightPercent = day.studyTimeMs / maxStudyTimeMs * 100;
    return Math.max(heightPercent, MIN_ACTIVE_BAR_PERCENT);
  }

  private _updateActivitySummary(): void {
    if (this.selectedBar) {
      this.activitySummary = {
        title: this.selectedBar.fullLabel,
        studyTimeMs: this.selectedBar.studyTimeMs,
        attemptsCount: this.selectedBar.attemptsCount,
      };
      return;
    }

    let studyTimeMs = 0;
    let attemptsCount = 0;
    for (const bar of this.activityBars) {
      studyTimeMs += bar.studyTimeMs;
      attemptsCount += bar.attemptsCount;
    }

    this.activitySummary = {
      title: this.translate.instant('STATISTICS.ACTIVITY.LAST_DAYS', { count: this.selectedRangeDays }),
      studyTimeMs,
      attemptsCount,
    };
  }

  private _formatAnsweredAt(answeredAt: number): string {
    const answeredDate = new Date(answeredAt);
    const time = answeredDate.toLocaleTimeString(this.locale, { hour: '2-digit', minute: '2-digit' });
    const todayStart = getDayStart(new Date());

    if (answeredAt >= todayStart.getTime()) {
      return this.translate.instant('STATISTICS.TODAY', { time });
    }
    if (answeredAt >= addDays(todayStart, -1).getTime()) {
      return this.translate.instant('STATISTICS.YESTERDAY', { time });
    }

    const date = answeredDate.toLocaleDateString(this.locale, { day: 'numeric', month: 'short' });
    return `${date}, ${time}`;
  }
}
