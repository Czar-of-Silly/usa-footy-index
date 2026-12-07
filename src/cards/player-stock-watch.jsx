import { T } from "../theme.mjs";
import { renderCard, cardFrame, cardTrunc, F_DISPLAY, F_MONO, F_SERIF } from "./share-cards.jsx";

const when = new Intl.DateTimeFormat("en-US", {timeZone:"America/New_York",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
const number = new Intl.NumberFormat("en-US");
export const stockWatchDate = value => when.format(new Date(value));
export const stockWatchMinutes = value => number.format(value) + " season minutes";
export const signedMove = value => value > 0 ? "+" + value : String(value);

export function renderPlayerStockCard({name,club,move}) {
  return renderCard(x => {
    const b = cardFrame(x,{kicker:"Player Stock Watch",title:name,sub:[club, move.season + " MLS regular season"].filter(Boolean).join(" · ")});
    const boxW=398, y=b.y+34;
    [move.from,move.to].forEach((point,i) => {
      const px=b.x+i*(b.w-boxW);
      x.fillStyle=T.card; x.fillRect(px,y,boxW,220);
      x.strokeStyle=T.border; x.strokeRect(px,y,boxW,220);
      x.fillStyle=T.accent; x.font=`700 17px ${F_MONO}`;
      x.fillText(i?"LATEST INDEX GRADE":"PREVIOUS INDEX GRADE",px+24,y+37);
      x.fillStyle=T.ink; x.font=`900 83px ${F_DISPLAY}`; x.fillText(String(point.grade),px+24,y+122);
      x.fillStyle=T.textDim; x.font=`700 19px ${F_MONO}`;
      x.fillText(cardTrunc(x,stockWatchMinutes(point.minutes),boxW-48),px+24,y+167);
      x.font=`400 19px ${F_SERIF}`; x.fillText(cardTrunc(x,stockWatchDate(point.generated),boxW-48),px+24,y+198);
    });
    x.fillStyle=move.delta>0?T.green:T.red; x.font=`900 67px ${F_DISPLAY}`;
    x.textAlign="center"; x.fillText(signedMove(move.delta),b.x+b.w/2,y+112);
    x.fillStyle=T.textDim; x.font=`700 15px ${F_MONO}`;x.fillText("GRADE POINTS",b.x+b.w/2,y+149);
    x.textAlign="left"; x.font=`400 20px ${F_SERIF}`;
    x.fillText("Same season and rating method. Grades are cumulative snapshots, not match ratings.",b.x,y+284);
  });
}
