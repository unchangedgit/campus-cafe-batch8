function getMonthName(month) {
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    if (month < 1 || month > 12) {
        return "Invalid Month";
    }
    return months[month - 1];
}

module.exports = getMonthName;