-- Seed general college knowledge for Jain University of Engineering, Kanakapura
-- (Faculty of Engineering and Technology, JAIN Global Campus)

insert into public.knowledge_documents (title, category, content, source_label, is_published)
select * from (
  values
    (
      'Campus Overview and Location',
      'campus',
      'Jain University of Engineering, Kanakapura (Faculty of Engineering and Technology - FET, under JAIN Deemed-to-be University) is located at JAIN Global Campus, 45th km, NH-209, Jakkasandra Post, Bangalore-Kanakapura Main Road, Ramanagara District, Karnataka - 562112. The campus spans roughly 350 acres in a green residential environment equipped with smart classrooms, research laboratories, central library, hostels, and sports complexes. Regular working hours for administrative offices are Monday to Friday 9:00 AM - 5:00 PM and Saturday 9:00 AM - 1:00 PM.',
      'Campus Prospectus',
      true
    ),
    (
      'Undergraduate B.Tech and Postgraduate M.Tech Courses',
      'courses',
      'Faculty of Engineering and Technology (FET), Kanakapura offers AICTE-approved and UGC-recognized programs: B.Tech (4 years) in Computer Science and Engineering (CSE), Information Science and Engineering (ISE), Aerospace Engineering, Mechanical Engineering (including Mechatronics & Robotics tracks), Civil Engineering, Electronics and Communication Engineering (ECE), Electrical and Electronics Engineering (EEE), and Food Technology. Lateral entry into 2nd year B.Tech is available for eligible diploma holders. Postgraduate M.Tech (2 years) specializations are offered in Computer Science, Structural Engineering, Aerospace Domains, and allied engineering tracks, alongside Ph.D. research programs.',
      'Academic Catalog',
      true
    ),
    (
      'Engineering Departments and Laboratories',
      'departments',
      'The Kanakapura engineering campus houses specialized academic departments: Computer Science & Engineering, Information Science & Engineering, Aerospace Engineering, Mechanical Engineering, Civil Engineering, Electronics & Communication Engineering, Electrical & Electronics Engineering, and Basic Sciences & Humanities. Each department maintains smart lecture halls, seminar rooms, project workspaces, high-speed campus Wi-Fi, and dedicated laboratory blocks for core coursework and student innovation projects.',
      'Department Guide',
      true
    ),
    (
      'Admissions Process and Eligibility Criteria',
      'admissions',
      'For B.Tech admission, candidates must have passed 10+2 (or equivalent) with Physics and Mathematics as compulsory subjects along with Chemistry, Computer Science, or Electronics as an optional subject, meeting minimum aggregate percentage requirements (typically 60% for general category; applicable relaxations as per norms). Admission is based on merit and performance in Jain Entrance Test (JET) or accepted national/state engineering entrance exams (such as JEE Main / KCET / COMEDK where applicable). For M.Tech admission, a relevant B.E./B.Tech degree with qualifying aggregate marks and GATE/JET score is required. Applications are submitted online via the official JAIN University admissions portal with 10th/12th marks cards, entrance scorecards, ID proof, and transfer certificate.',
      'Admissions Office',
      true
    ),
    (
      'Fee Structure and Payment Guidelines',
      'fees',
      'Annual tuition fees vary by engineering specialization (e.g., CSE, Aerospace, Mechanical, Civil, ECE, EEE) and admission category. Fee payments are processed semester-wise or annually through the official student ERP portal using net banking, UPI, debit/credit cards, or demand draft at the Accounts Office. Examination fees, hostel charges, and bus transport fees are billed separately from academic tuition. Students should verify exact current academic-year fee schedules with the Admissions or Accounts Office before payment.',
      'Accounts & Finance',
      true
    ),
    (
      'Scholarships and Financial Assistance',
      'scholarships',
      'JAIN (Deemed-to-be University) offers merit-based, sports, defense-ward, and need-based scholarships for eligible engineering students. Merit scholarships are awarded based on high entrance test scores or top academic CGPA performance across semesters. Continuance of merit scholarships typically requires maintaining prescribed minimum CGPA and attendance with no backlogs. Applications and supporting documents are submitted through the Student Welfare & Scholarship Cell at the start of the academic year.',
      'Scholarship Cell',
      true
    ),
    (
      'Faculty Directory and Student Advising',
      'faculty',
      'Each engineering department is led by a Head of Department (HoD) supported by Professors, Associate Professors, and Assistant Professors specializing in core and emerging domains. Every B.Tech student is assigned a Faculty Mentor/Class Advisor who monitors attendance, internal assessment marks, academic progress, and project guidance. Faculty office hours for student consultations are scheduled during weekday afternoons; students can also email their assigned department mentor via the college ERP.',
      'Academic Affairs',
      true
    ),
    (
      'On-Campus Hostels and Dining Facilities',
      'hostels',
      'JAIN Global Campus Kanakapura provides separate, secure residential hostels for boys and girls inside the campus. Rooms are available in shared and single-occupancy configurations (depending on availability) with beds, study desks, Wi-Fi connectivity, 24/7 security, wardens, laundry access, and medical support. The central dining/mess facility serves hygienic vegetarian and multi-cuisine meals on a fixed timetable, supplemented by campus cafeterias and food courts.',
      'Hostel Administration',
      true
    ),
    (
      'Library, Campus Transport and Sports Infrastructure',
      'campus',
      'The Central Library provides textbooks, reference volumes, print journals, digital databases (IEEE, Springer, Elsevier e-resources), and quiet reading halls. College buses operate daily along multiple routes connecting Bangalore city hubs to the Kanakapura Global Campus for day-scholar students and staff. Sports and fitness infrastructure includes an indoor multi-sports stadium, cricket and football grounds, athletic running tracks, swimming pool, and a gymnasium, plus an innovation and entrepreneurship incubation center.',
      'Campus Facilities Guide',
      true
    ),
    (
      'Placements, Internships and Career Training',
      'placements',
      'The Placement and Training Cell at FET Kanakapura conducts aptitude training, coding bootcamps, mock interviews, soft-skills workshops, and industry internships starting from the pre-final year. Major recruiters visiting the campus include TCS, Infosys, Wipro, Bosch, Siemens, Samsung, Deloitte, IBM, Accenture, Capgemini, and core engineering firms across IT, aerospace, manufacturing, and consulting sectors.',
      'Placement Cell',
      true
    ),
    (
      'Attendance, Examinations and Academic Calendar',
      'notices',
      'Students are required to maintain a minimum of 75% to 85% attendance (as notified per semester regulations) in each course to be eligible for end-semester examinations. Each semester includes Continuous Internal Assessments (CIA/mid-term tests, assignments, lab records) followed by Semester End Examinations (SEE). Re-evaluation, supplementary exam schedules, and academic holiday calendars are published on the official Examination Portal and campus notice boards.',
      'Controller of Examinations',
      true
    ),
    (
      'Student Helpdesk, ID Cards and Campus Support',
      'notices',
      'For student ID cards, bonafide certificates, bus pass registration, or ERP login issues, students can visit the Administrative Block Student Helpdesk on the Kanakapura campus during working hours (Monday-Friday, 9:00 AM - 4:30 PM). An on-campus health center with medical staff and ambulance support operates for student emergencies, and the Anti-Ragging & Student Grievance Redressal Cell ensures a safe, supportive campus environment.',
      'Student Helpdesk',
      true
    )
) as v(title, category, content, source_label, is_published)
where not exists (
  select 1 from public.knowledge_documents kd where kd.title = v.title
);
