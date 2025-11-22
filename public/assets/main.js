const API = "http://localhost:3000";

function getToken() {
  return localStorage.getItem("token");
}

async function loadCities() {
  const res = await fetch(`${API}/api/cities`);
  const data = await res.json();

  const select = document.getElementById("citySelect");
  if (select) {
    select.innerHTML = "";
    data.forEach(c => {
      select.innerHTML += `<option value="${c.id}">${c.name}</option>`;
    });
  }

  const adminCitySelect = document.getElementById("adminCitySelect");
  if (adminCitySelect) {
    adminCitySelect.innerHTML = "";
    data.forEach(c => {
      adminCitySelect.innerHTML += `<option value="${c.id}">${c.name}</option>`;
    });
  }

  const adminFilterCity = document.getElementById("adminFilterCity");
  if (adminFilterCity) {
    adminFilterCity.innerHTML = `<option value="">All</option>`;
    data.forEach(c => {
      adminFilterCity.innerHTML += `<option value="${c.id}">${c.name}</option>`;
    });
  }

  const adminBookingsCity = document.getElementById("adminBookingsCity");
  if (adminBookingsCity) {
    adminBookingsCity.innerHTML = `<option value="">All</option>`;
    data.forEach(c => {
      adminBookingsCity.innerHTML += `<option value="${c.id}">${c.name}</option>`;
    });
  }
}

// ---------- CUSTOMER: CARS ----------
async function loadCars() {
  const cityId = document.getElementById("citySelect").value;
  const res = await fetch(`${API}/api/cars?city_id=${cityId}`);
  const cars = await res.json();

  const list = document.getElementById("carList");
  list.innerHTML = "";
  cars.forEach(car => {
    list.innerHTML += `
      <div class="card">
        <div class="car-title">${car.brand} - ${car.model}</div>
        <div class="car-price">₹${car.price_per_day}/day</div>
        <button onclick="selectCar(${car.id})">Book Now</button>
      </div>
    `;
  });
}

function selectCar(carId) {
  localStorage.setItem("car_id", carId);
  window.location.href = "booking.html";
}

// ---------- BOOKING ----------
async function calculatePrice() {
  const car_id = localStorage.getItem("car_id");
  const startVal = document.getElementById("start_date")?.value;
  const endVal = document.getElementById("end_date")?.value;
  if (!car_id || !startVal || !endVal) return;

  const start = new Date(startVal);
  const end = new Date(endVal);
  const days = (end - start) / (1000 * 3600 * 24);
  if (days <= 0) {
    document.getElementById("pricePreview").innerText = "";
    return;
  }

  // We don't know city here; just fetch cars for city 1 (seed data) and find by id.
  const res = await fetch(`${API}/api/admin/cars`, {
    headers: { Authorization: `Bearer ${getToken()}` }
  });
  const cars = await res.json();
  const car = cars.find(c => c.id == car_id);
  if (!car) return;

  const total = days * car.price_per_day;
  document.getElementById("pricePreview").innerText =
    `Estimated Price: ₹${total} for ${days} days`;
}

async function bookCar() {
  const car_id = localStorage.getItem("car_id");
  const token = getToken();

  if (!token) {
    document.getElementById("msg").innerText = "Please login first!";
    return;
  }

  const payload = {
    car_id,
    start_date: document.getElementById("start_date").value,
    end_date: document.getElementById("end_date").value
  };

  const res = await fetch(`${API}/api/bookings`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  });

  const data = await res.json();
  document.getElementById("msg").innerText = data.message || "Success!";
}

// ---------- AUTH ----------
async function registerUser() {
  const payload = {
    name: document.getElementById("name").value,
    email: document.getElementById("email").value,
    password: document.getElementById("password").value
  };

  const res = await fetch(`${API}/api/auth/register`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  document.getElementById("msg").innerText = JSON.stringify(data);
}

async function login() {
  const payload = {
    email: document.getElementById("email").value,
    password: document.getElementById("password").value
  };

  const res = await fetch(`${API}/api/auth/login`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(payload)
  });

  const data = await res.json();

  if (data.error) {
    document.getElementById("msg").innerText = data.error;
    return;
  }

  localStorage.setItem("token", data.token);
  localStorage.setItem("user", JSON.stringify(data.user));

  if (data.user.role === "admin") {
    window.location.href = "admin.html";
  } else {
    window.location.href = "index.html";
  }
}

// ---------- CUSTOMER / ADMIN BOOKINGS ----------
async function loadBookings() {
  const list = document.getElementById("bookingList");
  if (!list) return;

  const token = getToken();
  if (!token) {
    list.innerHTML = "<p>Please login to view bookings.</p>";
    return;
  }

  const res = await fetch(`${API}/api/bookings`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();

  if (!Array.isArray(data) || data.length === 0) {
    list.innerHTML = "<p>No bookings found.</p>";
    return;
  }

  list.innerHTML = "";
  data.forEach(b => {
    list.innerHTML += `
      <div class="card">
        <div class="car-title">Booking #${b.id} - ${b.brand || ""} ${b.model || ""}</div>
        <p><strong>From:</strong> ${b.start_date}</p>
        <p><strong>To:</strong> ${b.end_date}</p>
        <p class="car-price"><strong>Total:</strong> ₹${b.total_price}</p>
      </div>
    `;
  });
}

// ---------- ADMIN FRONTEND ----------
async function adminAddCar() {
  const token = getToken();
  const msg = document.getElementById("adminMsg");
  if (!token) {
    msg.innerText = "Please login as admin.";
    return;
  }

  const payload = {
    city_id: document.getElementById("adminCitySelect").value,
    model: document.getElementById("adminModel").value,
    brand: document.getElementById("adminBrand").value,
    price_per_day: Number(document.getElementById("adminPrice").value),
    status: document.getElementById("adminStatus").value
  };

  const res = await fetch(`${API}/api/admin/cars`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  });

  const data = await res.json();
  msg.innerText = data.message || "Done";
  adminLoadCars();
}

async function adminLoadCars() {
  const tableBody = document.querySelector("#adminCarsTable tbody");
  if (!tableBody) return;

  const token = getToken();
  if (!token) {
    tableBody.innerHTML = "<tr><td colspan='7'>Please login as admin.</td></tr>";
    return;
  }

  const cityFilter = document.getElementById("adminFilterCity")?.value || "";
  const url = cityFilter ? `${API}/api/admin/cars?city_id=${cityFilter}` : `${API}/api/admin/cars`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const cars = await res.json();

  tableBody.innerHTML = "";
  cars.forEach(c => {
    tableBody.innerHTML += `
      <tr>
        <td>${c.id}</td>
        <td>${c.brand}</td>
        <td>${c.model}</td>
        <td>${c.city_name}</td>
        <td>₹${c.price_per_day}</td>
        <td>${c.status}</td>
        <td>
          <button onclick="adminToggleStatus(${c.id}, '${c.status === "available" ? "unavailable" : "available"}')">
            Set ${c.status === "available" ? "Unavailable" : "Available"}
          </button>
        </td>
      </tr>
    `;
  });
}

async function adminToggleStatus(id, newStatus) {
  const token = getToken();
  const res = await fetch(`${API}/api/admin/cars/${id}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    },
    body: JSON.stringify({ status: newStatus })
  });
  await res.json();
  adminLoadCars();
}

async function adminLoadBookings() {
  const container = document.getElementById("adminBookingsList");
  if (!container) return;

  const token = getToken();
  if (!token) {
    container.innerHTML = "<p>Please login as admin.</p>";
    return;
  }

  const cityId = document.getElementById("adminBookingsCity").value;
  const url = cityId ? `${API}/api/bookings?city_id=${cityId}` : `${API}/api/bookings`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();

  if (!Array.isArray(data) || data.length === 0) {
    container.innerHTML = "<p>No bookings found.</p>";
    return;
  }

  container.innerHTML = "";
  data.forEach(b => {
    container.innerHTML += `
      <div class="card">
        <div class="car-title">
          Booking #${b.id} - ${b.brand} ${b.model} (${b.city_name || ""})
        </div>
        <p>Customer ID: ${b.customer_id}</p>
        <p>From: ${b.start_date} → To: ${b.end_date}</p>
        <p class="car-price">Total: ₹${b.total_price}</p>
      </div>
    `;
  });
}

// ---------- INITIAL CALLS ----------
loadCities();
loadBookings();
adminLoadCars();
adminLoadBookings();