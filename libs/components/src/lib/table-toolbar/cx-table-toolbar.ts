import { ChangeDetectionStrategy, Component } from '@angular/core';
@Component({selector:'cx-table-toolbar',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,template:`<div class="toolbar"><ng-content /></div>`,styles:[`.toolbar{display:flex;gap:9px;flex-wrap:wrap;padding:15px;border-bottom:1px solid #eef0f5}.toolbar>*{min-height:44px}`]})
export class CxTableToolbar {}
