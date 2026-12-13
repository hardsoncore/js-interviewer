import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';

import { IonicModule } from '@ionic/angular';

import { StatisticsPageRoutingModule } from './statistics-routing.module';

import { StatisticsPage } from './statistics.page';

@NgModule({
    imports: [
      CommonModule,
      IonicModule,
      StatisticsPageRoutingModule,
      StatisticsPage
    ]
})
export class StatisticsPageModule {}
