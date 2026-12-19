// Sermon weeks. Add one entry per Sunday. From that Sunday through Saturday, the app's
// daily reading follows the sermon instead of the 60-day plan in plan.js.
//
//   date     the Sunday, as "YYYY-MM-DD"
//   series   series name, shown above the title (optional)
//   title    sermon title
//   passage  the sermon's main text, e.g. "John 1:1-18"
//   days     optional: a different reading or question for any day of the week, keyed
//            sun, mon, tue, wed, thu, fri, sat. Each may set ref, title and/or question.
//            Days left out reread the sermon passage with a different reflection question.
//
// Example:
//   {
//     date: "2027-01-03",
//     series: "The Gospel of John",
//     title: "The Word Became Flesh",
//     passage: "John 1:1-18",
//     days: {
//       wed: { ref: "Genesis 1:1-5", question: "How does John's opening echo Genesis 1?" },
//     },
//   },
window.SERMONS = [
];
