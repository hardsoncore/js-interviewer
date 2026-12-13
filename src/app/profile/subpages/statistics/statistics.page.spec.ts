import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import type { SegmentCustomEvent } from '@ionic/angular';
import { provideTranslateLoader, provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';

import { StatisticsPage } from './statistics.page';
import { StaticTranslateLoader } from 'src/app/i18n/static-translate.loader';
import { Languages } from 'src/app/enums/app.enum';
import { QuestionCategories, QuestionLevels } from 'src/app/enums/questions.enum';
import { AttemptSources, DayPeriods } from 'src/app/enums/statistics.enum';
import { Question } from 'src/app/models/question.model';
import { DailyActivity, UserStatistics } from 'src/app/models/statistics.model';
import { AppService } from 'src/app/services/app.service';
import { StatisticsService } from 'src/app/services/statistics.service';
import { addDays, getDayStart } from 'src/app/utils/day.utils';

describe('StatisticsPage', () => {
  // The data is built around the real current day, because a mocked clock would also stop Ionic's own timers.
  const todayStart = getDayStart(new Date());
  const question: Question = {
    id: 7,
    name: 'What is a closure?',
    answer: 'answers/7.md',
    level: QuestionLevels.middle,
    tags: [],
    category: QuestionCategories.javascript,
    structure: [],
  };

  let component: StatisticsPage;
  let fixture: ComponentFixture<StatisticsPage>;
  let statistics$: BehaviorSubject<UserStatistics>;
  let navigateSpy: jasmine.Spy;

  function buildDailyActivity(): DailyActivity[] {
    const dailyActivity: DailyActivity[] = [];
    for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
      dailyActivity.push({ dayStart: addDays(todayStart, -daysAgo), attemptsCount: 0, studyTimeMs: 0 });
    }
    dailyActivity[29] = { ...dailyActivity[29], attemptsCount: 2, studyTimeMs: 60_000 };
    dailyActivity[28] = { ...dailyActivity[28], attemptsCount: 1, studyTimeMs: 0 };
    return dailyActivity;
  }

  function buildStatistics(): UserStatistics {
    return {
      overall: { questionsCount: 4, masteredCount: 1, inProgressCount: 2, notStartedCount: 1, averageCorrectness: 55 },
      levelGroups: [
        { name: QuestionLevels.middle, questionsCount: 4, masteredCount: 1, inProgressCount: 2, notStartedCount: 1, averageCorrectness: 55 },
      ],
      categoryGroups: [
        { name: 'JavaScript', questionsCount: 3, masteredCount: 1, inProgressCount: 1, notStartedCount: 1, averageCorrectness: 60 },
        { name: '', questionsCount: 1, masteredCount: 0, inProgressCount: 1, notStartedCount: 0, averageCorrectness: 40 },
      ],
      attemptsCount: 3,
      quizAttemptsCount: 2,
      theoryAttemptsCount: 1,
      averageQuizCorrectness: 70,
      studyTimeMs: 60_000,
      averageAttemptDurationMs: 30_000,
      activeDaysCount: 2,
      currentStreak: 2,
      bestStreak: 2,
      dailyActivity: buildDailyActivity(),
      dayPeriodActivity: [
        { period: DayPeriods.morning, attemptsCount: 1 },
        { period: DayPeriods.afternoon, attemptsCount: 0 },
        { period: DayPeriods.evening, attemptsCount: 2 },
        { period: DayPeriods.night, attemptsCount: 0 },
      ],
      weakestQuestions: [{ question, correctness: 40, attemptsCount: 2, studyTimeMs: 45_000 }],
      longestStudiedQuestions: [{ question, correctness: 40, attemptsCount: 2, studyTimeMs: 45_000 }],
      recentAttempts: [{
        attempt: {
          questionId: 7,
          source: AttemptSources.quiz,
          correctness: 40,
          answeredAt: todayStart.getTime() + 1000,
          durationMs: 80_000,
        },
        question,
      }],
    };
  }

  function segmentEvent(value: number): SegmentCustomEvent {
    return { detail: { value } } as SegmentCustomEvent;
  }

  beforeEach(waitForAsync(() => {
    statistics$ = new BehaviorSubject<UserStatistics>(buildStatistics());
    TestBed.configureTestingModule({
      imports: [IonicModule.forRoot(), StatisticsPage],
      providers: [
        { provide: StatisticsService, useValue: { getStatistics: () => statistics$ } },
        { provide: AppService, useValue: { language: Languages.eng } },
        // ion-back-button needs the real router: Ionic's NavController subscribes to its events.
        provideRouter([]),
        provideTranslateService({ loader: provideTranslateLoader(StaticTranslateLoader), fallbackLang: Languages.eng, lang: Languages.eng }),
      ],
    }).compileComponents();

    navigateSpy = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(StatisticsPage);
    component = fixture.componentInstance;
  }));

  afterEach(() => fixture.destroy());

  describe('ngOnInit', () => {
    beforeEach(() => component.ngOnInit());

    it('should build the key number cards', () => {
      expect(component.kpiCards.length).toBe(6);
      expect(component.kpiCards[0].value).toBe('1 min');
      expect(component.kpiCards[1].caption).toBe('Quiz 2 · Theory 1');
    });

    it('should show a dash instead of zero when no attempt has a measured duration', () => {
      statistics$.next({ ...buildStatistics(), averageAttemptDurationMs: 0, quizAttemptsCount: 0 });

      expect(component.kpiCards[2].value).toBe('—');
      expect(component.kpiCards[3].value).toBe('—');
    });

    it('should find the busiest time of day', () => {
      expect(component.busiestPeriod).toBe(DayPeriods.evening);
      expect(component.periodBarPercent(1)).toBe(50);
    });

    it('should show the last seven days by default with today as the last bar', () => {
      const lastBar = component.activityBars[component.activityBars.length - 1];

      expect(component.activityBars.length).toBe(7);
      expect(lastBar.isToday).toBeTrue();
      expect(lastBar.heightPercent).toBe(100);
      expect(component.activitySummary).toEqual({ title: 'Last 7 days', studyTimeMs: 60_000, attemptsCount: 3 });
    });

    it('should keep a visible bar for a day with answers but without measured time', () => {
      const yesterdayBar = component.activityBars[component.activityBars.length - 2];

      expect(yesterdayBar.heightPercent).toBeGreaterThan(0);
    });
  });

  describe('activity chart interaction', () => {
    beforeEach(() => component.ngOnInit());

    it('should switch to thirty days and label only every seventh day', () => {
      component.selectRange(segmentEvent(30));

      const labeledBars = component.activityBars.filter(bar => bar.shortLabel !== '');
      expect(component.activityBars.length).toBe(30);
      expect(labeledBars.length).toBe(5);
      expect(component.activitySummary?.title).toBe('Last 30 days');
    });

    it('should show the selected day in the summary and return to the period on a second tap', () => {
      const todayBar = component.activityBars[component.activityBars.length - 1];

      component.toggleBar(todayBar);
      expect(component.selectedBar).toBe(todayBar);
      expect(component.activitySummary?.title).toBe(todayBar.fullLabel);

      component.toggleBar(todayBar);
      expect(component.selectedBar).toBeNull();
      expect(component.activitySummary?.title).toBe('Last 7 days');
    });

    it('should reset the selected day when the range changes', () => {
      component.toggleBar(component.activityBars[0]);

      component.selectRange(segmentEvent(30));

      expect(component.selectedBar).toBeNull();
    });
  });

  describe('formatDuration', () => {
    it('should format seconds, minutes and hours', () => {
      expect(component.formatDuration(0)).toBe('0 s');
      expect(component.formatDuration(45_000)).toBe('45 s');
      expect(component.formatDuration(120_000)).toBe('2 min');
      expect(component.formatDuration(125_000)).toBe('2 min 5 s');
      expect(component.formatDuration(3_900_000)).toBe('1 h 5 min');
    });
  });

  describe('describeAttempt', () => {
    it('should describe the source, result, duration and time of an attempt from today', () => {
      const attempt = buildStatistics().recentAttempts[0].attempt;
      const expectedTime = new Date(attempt.answeredAt).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' });

      expect(component.describeAttempt(attempt)).toBe(`Quiz · 40% · 1 min 20 s · Today, ${expectedTime}`);
    });

    it('should leave out the duration when it was not measured', () => {
      const attempt = { ...buildStatistics().recentAttempts[0].attempt, durationMs: 0, source: AttemptSources.theory };

      expect(component.describeAttempt(attempt)).not.toContain('min');
      expect(component.describeAttempt(attempt)).toContain('Theory · 40%');
    });
  });

  describe('openQuestion', () => {
    it('should open the theory page of the question', () => {
      component.openQuestion(7);

      expect(navigateSpy).toHaveBeenCalledWith(
        ['tabs/questions/question-info'],
        jasmine.objectContaining({ queryParams: { questionId: 7 } })
      );
    });
  });

  describe('template', () => {
    it('should render every section when there is history', () => {
      fixture.detectChanges();
      const element: HTMLElement = fixture.nativeElement;

      expect(element.querySelectorAll('.kpi-card').length).toBe(6);
      expect(element.querySelectorAll('.activity-chart__bar').length).toBe(7);
      expect(element.querySelectorAll('.bar-row').length).toBe(4);
      expect(element.querySelectorAll('.group-row').length).toBe(3);
      expect(element.textContent).toContain('Other');
      expect(element.textContent).toContain('What is a closure?');
      expect(element.querySelector('.empty-card')).toBeNull();
    });

    it('should replace the time-based sections with an explanation when there is no history', () => {
      // The test runs without zone.js, so new data does not mark an already rendered page for checking,
      // and the next check would report its stale view. The first page is closed and a new one is opened instead.
      fixture.destroy();
      statistics$.next({ ...buildStatistics(), attemptsCount: 0, recentAttempts: [], longestStudiedQuestions: [] });
      const noHistoryFixture = TestBed.createComponent(StatisticsPage);
      noHistoryFixture.detectChanges();
      const element: HTMLElement = noHistoryFixture.nativeElement;

      expect(element.querySelector('.empty-card')).not.toBeNull();
      expect(element.querySelector('.activity-chart')).toBeNull();
      noHistoryFixture.destroy();
    });
  });
});
