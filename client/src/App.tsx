import { lazy } from 'react'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { AuthProvider } from './app/AuthProvider'
import { RequireAdmin } from './app/RequireAdmin'
import { RedirectIfAuthed, RequireAuth } from './app/RequireAuth'
import { ThemeProvider } from './app/ThemeProvider'
import { AdminLayout } from './components/admin/AdminLayout'
import { DashboardLayout } from './components/dashboard/DashboardLayout'
import { Layout } from './components/layout/Layout'

// Route-level code splitting keeps the first load small.
const Home = lazy(() => import('./pages/Home'))
const Explore = lazy(() => import('./pages/Explore'))
const Categories = lazy(() => import('./pages/Categories'))
const Authors = lazy(() => import('./pages/Authors'))
const BookDetails = lazy(() => import('./pages/BookDetails'))
const About = lazy(() => import('./pages/About'))
const Contact = lazy(() => import('./pages/Contact'))
const NotFound = lazy(() => import('./pages/NotFound'))
const Login = lazy(() => import('./pages/auth/Login'))
const Register = lazy(() => import('./pages/auth/Register'))
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'))
const Account = lazy(() => import('./pages/Account'))
const Subscription = lazy(() => import('./pages/Subscription'))
const Reader = lazy(() => import('./pages/Reader'))
const Overview = lazy(() => import('./pages/dashboard/Overview'))
const MyBooks = lazy(() => import('./pages/dashboard/MyBooks'))
const BookForm = lazy(() => import('./pages/dashboard/BookForm'))
const AuthorProfilePage = lazy(() => import('./pages/dashboard/AuthorProfilePage'))
const ShelfPage = lazy(() => import('./pages/dashboard/ShelfPage'))
const Plans = lazy(() => import('./pages/Plans'))
const Notifications = lazy(() => import('./pages/Notifications'))
const AdminOverview = lazy(() => import('./pages/admin/AdminOverview'))
const AdminReviews = lazy(() => import('./pages/admin/AdminReviews'))
const AdminBooks = lazy(() => import('./pages/admin/AdminBooks'))
const AdminCategories = lazy(() => import('./pages/admin/AdminCategories'))
const AdminReports = lazy(() => import('./pages/admin/AdminReports'))
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers'))
const AdminAuthors = lazy(() => import('./pages/admin/AdminAuthors'))
const AdminSubscriptions = lazy(() => import('./pages/admin/AdminSubscriptions'))

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'explore', element: <Explore /> },
      {
        path: 'free-books',
        element: <Explore access="free" title="Free books" intro="Open any of these and start reading, no subscription needed." />,
      },
      {
        path: 'premium-books',
        element: <Explore access="premium" title="Premium books" intro="Titles available with a Standard or Premium plan." />,
      },
      { path: 'categories', element: <Categories /> },
      { path: 'authors', element: <Authors /> },
      { path: 'books/:slug', element: <BookDetails /> },
      { path: 'about', element: <About /> },
      { path: 'contact', element: <Contact /> },
      { path: 'plans', element: <Plans /> },
      { path: 'login', element: <RedirectIfAuthed><Login /></RedirectIfAuthed> },
      { path: 'register', element: <RedirectIfAuthed><Register /></RedirectIfAuthed> },
      { path: 'forgot-password', element: <ForgotPassword /> },
      { path: 'reset-password', element: <ResetPassword /> },
      { path: 'account', element: <RequireAuth><Account /></RequireAuth> },
      { path: 'subscription', element: <RequireAuth><Subscription /></RequireAuth> },
      { path: 'read/:slug', element: <RequireAuth><Reader /></RequireAuth> },
      {
        path: 'dashboard',
        element: <RequireAuth><DashboardLayout /></RequireAuth>,
        children: [
          { index: true, element: <Overview /> },
          { path: 'library', element: <ShelfPage kind="library" /> },
          { path: 'favourites', element: <ShelfPage kind="favourites" /> },
          { path: 'history', element: <ShelfPage kind="history" /> },
          { path: 'books', element: <MyBooks /> },
          { path: 'books/new', element: <BookForm /> },
          { path: 'books/:id/edit', element: <BookForm /> },
          { path: 'author', element: <AuthorProfilePage /> },
        ],
      },
      { path: 'notifications', element: <RequireAuth><Notifications /></RequireAuth> },
      {
        path: 'admin',
        element: <RequireAuth><RequireAdmin><AdminLayout /></RequireAdmin></RequireAuth>,
        children: [
          { index: true, element: <AdminOverview /> },
          { path: 'reviews', element: <AdminReviews /> },
          { path: 'books', element: <AdminBooks /> },
          { path: 'categories', element: <AdminCategories /> },
          { path: 'reports', element: <AdminReports /> },
          { path: 'users', element: <AdminUsers /> },
          { path: 'authors', element: <AdminAuthors /> },
          { path: 'subscriptions', element: <AdminSubscriptions /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
])

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </ThemeProvider>
  )
}
