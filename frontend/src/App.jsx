import { BrowserRouter, Routes, Route } from "react-router-dom";
import Payment from "./pages/Payment";
import Success from "./pages/Success";
import Theatre from "./pages/Theatre";
import ShowTime from "./pages/ShowTime";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Home from "./pages/Home";
import MovieDetails from "./pages/MovieDetails";
import SeatSelection from "./pages/SeatSelection";
import TicketSummary from "./pages/TicketSummary";
import MyBookings from "./pages/MyBookings";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/home" element={<Home />} />
        <Route path="/movies/:idOrSlug" element={<MovieDetails />} />
        <Route path="/leo" element={<MovieDetails propSlug="leo" />} />
        <Route path="/vikram" element={<MovieDetails propSlug="vikram" />} />
        <Route path="/jailer" element={<MovieDetails propSlug="jailer" />} />
        <Route path="/karuppu" element={<MovieDetails propSlug="karuppu" />} />
        <Route path="/theatre" element={<Theatre />} />
        <Route path="/showtime" element={<ShowTime />} />
        <Route path="/seat" element={<SeatSelection />} />
        <Route path="/payment" element={<Payment />} />
        <Route path="/success" element={<Success />} />
        <Route path="/summary" element={<TicketSummary />} />
        <Route path="/my-bookings" element={<MyBookings />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
