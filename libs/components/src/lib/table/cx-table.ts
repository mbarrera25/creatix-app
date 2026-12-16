import { ChangeDetectionStrategy, Component } from '@angular/core';
@Component({selector:'cx-table',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,template:`<div class="scroll"><ng-content /></div>`,styles:[`.scroll{overflow-x:auto}`]})
export class CxTable {}
