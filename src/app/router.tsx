import { createBrowserRouter } from 'react-router-dom';

import { ProtectedRoute, PublicOnlyRoute } from '@/features/auth';
import { HomeRedirect } from '@/features/auth/components/HomeRedirect';

import { LoginPage } from '@/pages/LoginPage';
import { MountainSelectPage } from '@/pages/MountainSelectPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { SignupPage } from '@/pages/SignupPage';
import { RouteSetupPage } from '@/pages/RouteSetupPage';
import { RouteResultsPage } from '@/pages/RouteResultsPage';
import { MyCoursesPage } from '@/pages/MyCoursesPage';
import { CourseDetailPage } from '@/pages/CourseDetailPage';
import { CourseEditPage } from '@/pages/CourseEditPage';
import { CourseImportPage } from '@/pages/CourseImportPage';
import { MyPage } from '@/pages/MyPage';
import { ProfileEditPage } from '@/pages/ProfileEditPage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <HomeRedirect />,
  },
  {
    element: <PublicOnlyRoute />,
    children: [
      {
        path: '/login',
        element: <LoginPage />,
      },
      {
        path: '/signup',
        element: <SignupPage />,
      },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: '/mountains',
        element: <MountainSelectPage />,
      },
      {
        path: '/terrain-3d',
        lazy: async () => ({
          Component: (await import('@/pages/Terrain3DPage')).Terrain3DPage,
        }),
      },
      {
        path: '/routes/setup',
        element: <RouteSetupPage />,
      },
      {
        path: '/routes/compare',
        lazy: async () => ({
          Component: (await import('@/pages/RouteComparePage')).RouteComparePage,
        }),
      },
      {
        path: '/routes/results',
        element: <RouteResultsPage />,
      },
      {
        path: '/my-courses',
        element: <MyCoursesPage />,
      },
      {
        path: '/my-courses/compare',
        lazy: async () => ({
          Component: (await import('@/pages/CourseComparePage')).CourseComparePage,
        }),
      },
      {
        path: '/my-courses/import',
        element: <CourseImportPage />,
      },
      {
        path: '/my-courses/:courseId',
        element: <CourseDetailPage />,
      },
      {
        path: '/my-courses/:courseId/edit',
        element: <CourseEditPage />,
      },
      {
        path: '/my-page',
        element: <MyPage />,
      },
      {
        path: '/my-page/edit',
        element: <ProfileEditPage />,
      },
    ],
  },
  {
    path: '*',
    element: <NotFoundPage />,
  },
]);
