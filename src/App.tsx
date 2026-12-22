// src/App.tsx
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './app/providers/AuthProvider'
import { SomitySettingsProvider } from './app/context/SomitySettingsProvider'
import AppRoutes from './app/routes/AppRoutes'
import ErrorBoundary from './components/ErrorBoundary'

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SomitySettingsProvider>
          <ErrorBoundary>
            <AppRoutes />
          </ErrorBoundary>
        </SomitySettingsProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App