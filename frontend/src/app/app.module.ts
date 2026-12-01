import { BrowserModule } from '@angular/platform-browser';
import { NgModule, CUSTOM_ELEMENTS_SCHEMA, provideZonelessChangeDetection, APP_INITIALIZER, ApplicationRef, DoBootstrap } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ROUTES } from './routes/routes';
import { AppComponent } from './app.component';
import { ScenarioEditorComponent } from './scenario-editor/scenario-editor.component';
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { ApiService } from './Services/api.service';
import { StoriesBarComponent } from './stories-bar/stories-bar.component';
import { ParentComponent } from './parent/parent.component';
import { LoginComponent } from './login/login.component';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { AuthGuard } from './guards/auth.guard';
import { MatTableModule } from '@angular/material/table';
import { MatListModule } from '@angular/material/list';
import { ExampleComponent } from './example-table/example.component';
import { ExampleTableComponent } from './example-table/example-table.component';
import { EditableComponent } from './editable/editable.component';
import { ViewModeDirective } from './directives/view-mode.directive';
import { EditModeDirective } from './directives/edit-mode.directive';
import { EditableOnEnterDirective } from './directives/edit-on-enter.directive';
import { FocusableDirective } from './editable/focusable.directive';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { TermsComponent } from './terms/terms.component';
import { StoryEditorComponent } from './story-editor/story-editor.component';
import { AccountManagementComponent } from './account-management/account-management.component';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ReportComponent } from './report/report.component';
import { RegistrationComponent } from './registration/registration.component';
import { PasswordConfirmedValidatorDirective } from './directives/password-confirmed.directive';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { CarouselModule } from 'ngx-owl-carousel-o';
import { ResetPasswordComponent } from './reset-password/reset-password.component';
import { ConfirmResetPasswordComponent } from './confirm-reset-password/confirm-reset-password.component';
import {
	DEFAULT_TIMEOUT,
	TimeoutInterceptor
} from './Services/timeout-interceptor.interceptor';
import { HttpLoggerInterceptor } from './Services/http-logger.interceptor';
import { ReportHistoryComponent } from './report-history/report-history.component';
import { ClipboardModule } from '@angular/cdk/clipboard';
import { LoggerModule, NGXLogger, NgxLoggerLevel } from 'ngx-logger';
import { initBackendAndLogger } from './Services/logger-config';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import {MatSelectModule} from '@angular/material/select';
import { LayoutModalComponent } from './modals/layout-modal/layout-modal.component';
import { CreateNewGroupComponent } from './modals/create-new-group/create-new-group.component';
import { CreateCustomProjectComponent } from './modals/create-custom-project/create-custom-project.component';
import { DisconnectJiraAccountComponent} from './modals/disconnect-jira-account/disconnect-jira-account.component';
import { DeleteAccountComponent } from './modals/delete-account/delete-account.component';
import { AddBlockFormComponent } from './modals/add-block-form/add-block-form.component';
import { SaveBlockFormComponent } from './modals/save-block-form/save-block-form.component';
import { NewStepRequestComponent } from './modals/new-step-request/new-step-request.component';
import { RenameScenarioComponent } from './modals/rename-scenario/rename-scenario.component';
import { RenameStoryComponent } from './modals/rename-story/rename-story.component';
import { WorkgroupEditComponent } from './modals/workgroup-edit/workgroup-edit.component';
import { CreateNewStoryComponent } from './modals/create-new-story/create-new-story.component';
import { UpdateGroupComponent } from './modals/update-group/update-group.component';
import { ChangeJiraAccountComponent } from './modals/change-jira-account/change-jira-account.component';
import { RepoSwichComponent } from './modals/repo-swich/repo-swich.component';
import {MatExpansionModule} from '@angular/material/expansion';
import { CreateScenarioComponent } from './modals/create-scenario/create-scenario.component';
import { ResizeInputDirective } from './directives/resize-input.directive';
import { RenameBackgroundComponent } from './modals/rename-background/rename-background.component';
import { BaseEditorComponent } from './base-editor/base-editor.component';
import { NewExampleComponent } from './modals/new-example/new-example.component';
import { ImportModalComponent } from './modals/import-modal/import-modal.component';
import { ConfirmDialogComponent } from './modals/confirm-dialog/confirm-dialog.component';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { EditBlockComponent } from './modals/edit-block/edit-block.component';
import { ThemingService } from './Services/theming.service';
import { ConfirmResetPasswordPopupComponent } from './confirm-reset-password-popup/confirm-reset-password-popup.component';
import { MatInputModule} from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { WindowSizeComponent } from './modals/window-size/window-size.component';
import { FileExplorerModalComponent } from './modals/file-explorer-modal/file-explorer-modal.component';
import { ExecutionListComponent } from './modals/execution-list/execution-list.component';
import { FileManagerComponent } from './file-manager/file-manager.component';
import {MatCheckboxModule} from '@angular/material/checkbox';


@NgModule({
	declarations: [],
	imports: [
		BrowserModule,
		BrowserAnimationsModule,
		FormsModule,
		ReactiveFormsModule,
		MatTableModule,
		MatListModule,
		MatSelectModule,
		RouterModule.forRoot(ROUTES),
		FormsModule,
		ClipboardModule,
		DragDropModule,
		MatProgressSpinnerModule,
		CarouselModule,
		LoggerModule.forRoot({
			// Placeholder only: initBackendAndLogger replaces it with the runtime API_SERVER once /backendInfo is loaded.
			serverLoggingUrl: 'http://localhost:8080/api/v1/logs',
			level: NgxLoggerLevel.DEBUG,
			// Only errors reach the backend: DEBUG shipped every request/debug line to POST /api/v1/logs,
			// which exceeds the server's 60/min logLimiter and produced 429s on scenario/modal pages.
			serverLogLevel: NgxLoggerLevel.ERROR
		}),
		MatSnackBarModule,
		MatSlideToggleModule,
		MatIconModule,
		MatExpansionModule,
		MatTabsModule,
		MatButtonModule,
		MatDialogModule,
		MatTooltipModule,
		MatFormFieldModule,
		MatInputModule,
		MatMenuModule,
		MatCheckboxModule,
		ScenarioEditorComponent,
		StoriesBarComponent,
		ParentComponent,
		LoginComponent,
		ExampleTableComponent,
		ViewModeDirective,
		EditModeDirective,
		EditableComponent,
		FocusableDirective,
		EditableOnEnterDirective,
		TermsComponent,
		AccountManagementComponent,
		StoryEditorComponent,
		RegistrationComponent,
		PasswordConfirmedValidatorDirective,
		ReportComponent,
		ResetPasswordComponent,
		ConfirmResetPasswordComponent,
		ReportHistoryComponent,
		LayoutModalComponent,
		CreateNewGroupComponent,
		CreateCustomProjectComponent,
		DisconnectJiraAccountComponent,
		DeleteAccountComponent,
		AddBlockFormComponent,
		SaveBlockFormComponent,
		NewStepRequestComponent,
		RenameScenarioComponent,
		RenameStoryComponent,
		WorkgroupEditComponent,
		CreateNewStoryComponent,
		UpdateGroupComponent,
		ChangeJiraAccountComponent,
		RepoSwichComponent,
		CreateScenarioComponent,
		EditBlockComponent,
		ResizeInputDirective,
		RenameBackgroundComponent,
		BaseEditorComponent,
		NewExampleComponent,
		ExampleComponent,
		ImportModalComponent,
		ConfirmDialogComponent,
		ConfirmResetPasswordPopupComponent,
		WindowSizeComponent,
		FileExplorerModalComponent,
		ExecutionListComponent,
		FileManagerComponent,
		AppComponent
	],
	providers: [
		provideZonelessChangeDetection(),
		ApiService,
		AuthGuard,
		[{ provide: HTTP_INTERCEPTORS, useClass: TimeoutInterceptor, multi: true }],
		[
			{
				provide: HTTP_INTERCEPTORS,
				useClass: HttpLoggerInterceptor,
				multi: true
			}
		],
		[{ provide: DEFAULT_TIMEOUT, useValue: 120000 }],
		ThemingService,
		{
			provide: APP_INITIALIZER,
			useFactory: (apiService: ApiService, logger: NGXLogger) => () => initBackendAndLogger(apiService, logger),
			deps: [ApiService, NGXLogger],
			multi: true
		},
		provideHttpClient(withXhr(), withInterceptorsFromDi())
	],
	schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class AppModule implements DoBootstrap {
	// AppComponent is standalone, so it cannot go into @NgModule.bootstrap (throws NG6009 at startup).
	// ngDoBootstrap is the NgModule hook for bootstrapping a standalone root component instead.
	ngDoBootstrap(appRef: ApplicationRef): void {
		appRef.bootstrap(AppComponent);
	}
}
