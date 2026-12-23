import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { loginUser, saveSession } from "../api/client";

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const returnTo = location.state?.returnTo || "/home";
  const returnState = location.state?.returnState || null;
  const notice = location.state?.notice || "";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);
    try {
      const data = await loginUser(email.trim(), password);
      if (data?.token) {
        saveSession(data.token, data.user);
        navigate(returnTo, { state: returnState, replace: true });
      } else {
        setError("Login succeeded but no session token was returned.");
      }
    } catch (err) {
      setError(err.message || "Invalid email or password.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-vh-100 d-flex align-items-center justify-content-center py-5">
      <div className="container">
        <div className="row justify-content-center">
          <div className="col-12 col-md-8 col-lg-5">
            <div className="glass-card p-4 p-md-5 shadow-lg border-0">
              <div className="text-center mb-4">
                <div className="d-inline-flex align-items-center justify-content-center bg-danger bg-opacity-25 rounded-circle p-3 mb-3 text-danger fs-2">
                  <i className="bi bi-film"></i>
                </div>
                <h2 className="fw-bold text-light mb-1">Welcome Back</h2>
                <p className="text-secondary small">Sign in to book your favorite movie tickets</p>
              </div>

              {notice && (
                <div className="alert alert-warning py-2 small">
                  <i className="bi bi-info-circle me-1"></i> {notice}
                </div>
              )}

              {error && (
                <div className="alert alert-danger py-2 small">
                  <i className="bi bi-exclamation-triangle me-1"></i> {error}
                </div>
              )}

              <form onSubmit={handleSubmit}>
                <div className="mb-3">
                  <label className="form-label text-light small fw-medium">Email Address</label>
                  <div className="input-group">
                    <span className="input-group-text bg-dark border-secondary text-secondary">
                      <i className="bi bi-envelope"></i>
                    </span>
                    <input
                      type="email"
                      className="form-control cinema-input"
                      placeholder="name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="mb-4">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <label className="form-label text-light small fw-medium">Password</label>
                    <a href="#forgot" className="text-danger small text-decoration-none">Forgot password?</a>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-dark border-secondary text-secondary">
                      <i className="bi bi-lock"></i>
                    </span>
                    <input
                      type="password"
                      className="form-control cinema-input"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <button type="submit" disabled={isLoading} className="btn btn-cinema w-100 py-2 mb-3">
                  {isLoading ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                      Signing In...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-box-arrow-in-right me-2"></i> Sign In
                    </>
                  )}
                </button>
              </form>

              <div className="text-center border-top border-secondary border-opacity-25 pt-3">
                <p className="text-secondary mb-0">
                  Don&apos;t have an account?{" "}
                  <Link to="/register" className="text-danger text-decoration-none fw-semibold">
                    Create Account
                  </Link>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Login;
