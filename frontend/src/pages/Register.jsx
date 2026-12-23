import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { registerUser, saveSession } from "../api/client";

function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    setIsLoading(true);
    try {
      const data = await registerUser({
        name: name.trim(),
        email: email.trim(),
        password,
        phone: phone.trim(),
      });
      if (data?.token) {
        saveSession(data.token, data.user);
        navigate("/home", { replace: true });
      } else {
        setError("Registration succeeded but no session token was returned.");
      }
    } catch (err) {
      setError(err.message || "Could not create account. Please try again.");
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
                  <i className="bi bi-person-plus"></i>
                </div>
                <h2 className="fw-bold text-light mb-1">Create Account</h2>
                <p className="text-secondary small">Join CinePass for quick ticket booking &amp; exclusive offers</p>
              </div>

              {error && (
                <div className="alert alert-danger py-2 small">
                  <i className="bi bi-exclamation-triangle me-1"></i> {error}
                </div>
              )}

              <form onSubmit={handleSubmit}>
                <div className="mb-3">
                  <label className="form-label text-light small fw-medium">Full Name</label>
                  <div className="input-group">
                    <span className="input-group-text bg-dark border-secondary text-secondary">
                      <i className="bi bi-person"></i>
                    </span>
                    <input
                      type="text"
                      className="form-control cinema-input"
                      placeholder="John Doe"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                </div>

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

                <div className="mb-3">
                  <label className="form-label text-light small fw-medium">Phone Number (optional)</label>
                  <div className="input-group">
                    <span className="input-group-text bg-dark border-secondary text-secondary">
                      <i className="bi bi-telephone"></i>
                    </span>
                    <input
                      type="tel"
                      className="form-control cinema-input"
                      placeholder="+91 9876543210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                </div>

                <div className="mb-4">
                  <label className="form-label text-light small fw-medium">Password</label>
                  <div className="input-group">
                    <span className="input-group-text bg-dark border-secondary text-secondary">
                      <i className="bi bi-lock"></i>
                    </span>
                    <input
                      type="password"
                      className="form-control cinema-input"
                      placeholder="At least 6 characters"
                      minLength={6}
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
                      Creating Account...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-person-check me-2"></i> Register Now
                    </>
                  )}
                </button>
              </form>

              <div className="text-center border-top border-secondary border-opacity-25 pt-3">
                <p className="text-secondary mb-0">
                  Already have an account?{" "}
                  <Link to="/" className="text-danger text-decoration-none fw-semibold">
                    Sign In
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

export default Register;
