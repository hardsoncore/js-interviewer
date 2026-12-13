import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ProfilePage } from './profile.page';

const routes: Routes = [
  {
    path: '',
    component: ProfilePage,
  },
  {
    path: 'how-to-learn',
    loadChildren: () => import('./subpages/how-to-learn/how-to-learn.module').then( m => m.HowToLearnPageModule)
  },
  {
    path: 'statistics',
    loadChildren: () => import('./subpages/statistics/statistics.module').then(module => module.StatisticsPageModule)
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class ProfilePageRoutingModule {}
