import random
from datetime import datetime, timedelta

random.seed(42)

shifts = ['A', 'B', 'C', 'D', 'E']
airlines = ['MSR', 'ETH', 'BAW', 'KLM', 'LDA', 'SAS', 'UAE', 'AFR', 'DLH', 'RYR', 'THY', 'QTR', 'SVA', 'GFA']
airports = ['HECA', 'HAAB', 'EGLL', 'EHAM', 'LFPG', 'ESGG', 'OMDB', 'LEMD', 'EDDF', 'LTFJ', 'OTHH', 'OERK', 'OBBI', 'HESH', 'HELX', 'HESN']

ctrls_by_shift = {
    'A': ['Ahmed Hassan', 'Khalid Mansour', 'Nabil Fouad', 'Karim Amin'],
    'B': ['Ali Mahmoud', 'Mahmoud Salah', 'Wael Ibrahim', 'Tamer Hassan'],
    'C': ['Omar Khalid', 'Hassan Hamdy', 'Hossam El Din', 'Sherif Adel'],
    'D': ['Youssef Nabil', 'Tarek Elsaid', 'Mona Ahmed', 'Sara Mahmoud'],
    'E': ['Ahmed Tarek', 'Sami Elsharkawy', 'Lina Youssef', 'Nadia Hassan']
}

output = []
header = 'datetime,controller_name,work_hours,total_flights,shift,flight_callsign,flight_type,origin_dest,time_at_80nm,performance_mm_ss,hold_entry_time,hold_exit_time,delay_min'
output.append(header)

base_date = datetime(2024, 3, 15)

all_controllers = []
for shift_list in ctrls_by_shift.values():
    all_controllers.extend(shift_list)

flight_counts = {ctrl: 0 for ctrl in all_controllers}

records = []

for day in range(3):
    for i in range(334):
        hour = random.randint(0, 23)
        minute = random.randint(0, 59)
        dt = base_date + timedelta(days=day, hours=hour, minutes=minute)
        
        shift = random.choice(shifts)
        ctrl = random.choice(ctrls_by_shift[shift])
        airline = random.choice(airlines)
        flight_num = random.randint(100, 999)
        callsign = airline + str(flight_num)
        is_arr = random.choice([True, False])
        flight_type = 'arrival' if is_arr else 'departure'
        origin_dest = random.choice(airports)
        
        perf_min = random.randint(15, 31)
        perf_sec = random.randint(0, 59)
        perf = f"{perf_min:02d}:{perf_sec:02d}"
        
        has_hold = perf_min > 23 and random.choice([True, False])
        hold_entry = ''
        hold_exit = ''
        delay = 0
        
        if has_hold:
            hold_delay = random.randint(5, 15)
            delay = hold_delay
            h = hour
            m = minute + perf_min + 5
            if m >= 60:
                h += 1
                m -= 60
            hold_entry = f"{h % 24:02d}:{m:02d}"
            exit_h = (h + (m + hold_delay) // 60) % 24
            exit_m = (m + hold_delay) % 60
            hold_exit = f"{exit_h:02d}:{exit_m:02d}"
        
        perf_time_hour = hour
        perf_time_min = minute + perf_min
        if perf_time_min >= 60:
            perf_time_hour += 1
            perf_time_min -= 60
        time_at_80 = f"{perf_time_hour % 24:02d}:{perf_time_min:02d}"
        
        flight_counts[ctrl] += 1
        
        line = f"{dt.strftime('%Y-%m-%d %H:%M')},{ctrl},8,{flight_counts[ctrl]},{shift},{callsign},{flight_type},{origin_dest},{time_at_80},{perf},{hold_entry},{hold_exit},{delay}"
        records.append((dt, ctrl, line))

records.sort(key=lambda x: (x[0], x[1]))

for _, _, line in records:
    output.append(line)

with open(r'C:\Users\pc\Desktop\first open ai\cairo_atc_dashboard\sample_data.csv', 'w', encoding='utf-8') as f:
    f.write('\n'.join(output))

print(f"Generated {len(output) - 1} records")
print("\nController flight counts:")
for ctrl, count in sorted(flight_counts.items()):
    print(f"  {ctrl}: {count} flights")
