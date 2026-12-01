import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { ReportService } from './report.service';

describe('ReportService', () => {

	beforeEach(() => {
		TestBed.configureTestingModule({
			imports: [HttpClientTestingModule, MatSnackBarModule]

		});
		sessionStorage.setItem('url_backend', 'http://localhost:8080/api/v1');
	});
	afterEach(() => {
		sessionStorage.removeItem('url_backend');
	});
	describe('create', () => {
		it('should be created', () => {
			const service = TestBed.inject(ReportService);
			expect(service).toBeTruthy();
		});
	});
});
