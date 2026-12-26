import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const authRefreshInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const isAuthEndpoint =
    req.url.includes('/api/auth/login') ||
    req.url.includes('/api/auth/refresh') ||
    req.url.includes('/api/auth/logout');

  if (isAuthEndpoint || req.headers.has('X-Auth-Retried')) {
    return next(req);
  }

  return next(req).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
        return throwError(() => error);
      }
      return from(auth.refreshAccessToken()).pipe(
        switchMap((newToken) => {
          if (!newToken) return throwError(() => error);
          const retried = req.clone({
            setHeaders: {
              Authorization: `Bearer ${newToken}`,
              'X-Auth-Retried': '1',
            },
          });
          return next(retried);
        }),
      );
    }),
  );
};
