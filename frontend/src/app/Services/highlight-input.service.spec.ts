import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { MatSnackBarModule } from '@angular/material/snack-bar';

import { HighlightInputService } from './highlight-input.service';

const RESOLVE_URL = 'http://localhost:8080/api/v1/stories/special-command-resolutions';

describe('HighlightInputService', () => {
	let service: HighlightInputService;
	let httpMock: HttpTestingController;
	let attached: HTMLElement[] = [];

	beforeEach(() => {
		TestBed.configureTestingModule({
			imports: [HttpClientTestingModule, MatSnackBarModule]
		});
		service = TestBed.inject(HighlightInputService);
		httpMock = TestBed.inject(HttpTestingController);
		// resolveSpecialCommand reads the backend URL from localStorage
		localStorage.setItem('url_backend', 'http://localhost:8080/api/v1');
	});

	afterEach(() => {
		localStorage.removeItem('url_backend');
		attached.forEach(el => el.remove());
		attached = [];
		httpMock.verify();
	});

	it('should be created', () => {
		expect(service).toBeTruthy();
	});

	/** Creates a contenteditable-like div attached to the document so tooltip lookups by id succeed */
	function createField(text: string): HTMLElement {
		const el = document.createElement('div');
		el.textContent = text;
		document.body.appendChild(el);
		attached.push(el);
		return el;
	}

	/** Reads the text the service wrote into the data-tooltip attribute of the special-command span */
	function tooltipText(el: HTMLElement): string | null {
		const span = el.querySelector<HTMLElement>('span[id^="specialInputId"]');
		expect(span).not.toBeNull();
		return span!.getAttribute('data-tooltip');
	}

	describe('XSS protection (stored step text is untrusted)', () => {

		it('should not create an <img> element from plain step text with an onerror payload', () => {
			const payload = '<img src=x onerror=alert(1)>';
			const field = createField(payload);

			service.highlightInput(field, true);

			// Regression: textContent was assigned to innerHTML unescaped, so the image ran its onerror handler.
			expect(field.querySelector('img')).toBeNull();
			expect(field.textContent).toBe(payload);
		});

		it('should keep the payload as text inside regex highlighting and still create highlight spans', () => {
			const payload = '{Regex:<img src=x onerror=alert(1)>}';
			const field = createField(payload);

			const detected = service.highlightInput(field, true, false, false, 0, 'So I can see the text', true);

			expect(detected).toBe(true);
			expect(field.querySelector('img')).toBeNull();
			expect(field.querySelectorAll('span').length).toBeGreaterThan(0);
			expect(field.textContent).toBe(payload);
		});

		it('should pass the unescaped special command to the API', () => {
			const command = '@@Day,1@@format:a&b<c€€';
			const field = createField(command);

			service.highlightInput(field, true);

			// Escaped text is used for the markup, but the backend must receive the original characters.
			const req = httpMock.expectOne(RESOLVE_URL);
			expect(req.request.body).toEqual({ command });
			req.flush({ resolved: 'resolved' });
			expect(field.querySelector('img')).toBeNull();
			expect(field.textContent).toBe(command);
		});
	});

	describe('special command tooltip (data-tooltip is read as text by CSS, never parsed as HTML)', () => {
		const command = '@@Day,1@@format:<img src=x onerror=alert(1)>€€';

		it('should show the resolved string in the tooltip, not an object', () => {
			// Regression: the backend answers { resolved }, so the tooltip used to show "[object Object]".
			const field = createField('@@Day,1@@format:Mon€€');

			service.highlightInput(field, true);
			httpMock.expectOne(RESOLVE_URL).flush({ resolved: 'Monday' });

			expect(tooltipText(field)).toBe('Monday');
		});

		it('should show an echoed command literally in the "Unknown command" tooltip', () => {
			const field = createField(command);

			service.highlightInput(field, true);
			httpMock.expectOne(RESOLVE_URL).flush({ resolved: command });

			expect(tooltipText(field)).toBe('Unknown command: @@Day,1@@format:<img src=x onerror=alert(1)>€€');
			expect(field.querySelector('img')).toBeNull();
		});

		it('should show the backend error message literally and create no element from it', () => {
			// The 400 message echoes the user's command, so it is untrusted: it must render as text, never as markup in the tooltip.
			const field = createField(command);

			service.highlightInput(field, true);
			httpMock.expectOne(RESOLVE_URL).flush(
				{ error: 'Found: <img src=x onerror=alert(1)>' },
				{ status: 400, statusText: 'Bad Request' }
			);

			expect(tooltipText(field)).toBe('Error: Found: <img src=x onerror=alert(1)>');
			expect(field.querySelector('img')).toBeNull();
		});

		it('should not set a uk-tooltip attribute (UIkit is removed, the tooltip is CSS-only)', () => {
			const field = createField('@@Day,1@@format:Mon€€');

			service.highlightInput(field, true);
			httpMock.expectOne(RESOLVE_URL).flush({ resolved: 'Monday' });

			const span = field.querySelector<HTMLElement>('span[id^="specialInputId"]');
			expect(span!.hasAttribute('uk-tooltip')).toBe(false);
		});
	});
});
